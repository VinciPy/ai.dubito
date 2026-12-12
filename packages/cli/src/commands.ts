import { readFile, writeFile, mkdir, readdir, stat, chmod } from "node:fs/promises";
import { homedir } from "node:os";
import { execFileSync } from "node:child_process";
import { join, relative, isAbsolute } from "node:path";
import {
  MEMORY_DIR,
  Frontmatter,
  MemoryType,
  Scope,
  CheckKind,
  applyMerge,
  detectSecrets,
  findDuplicate,
  lint,
  loadAll,
  promote,
  promotionReason,
  redact,
  reinforce,
  resolveConflicts,
  save,
  serializeMemory,
  slugify,
  planMerges,
  memoryPath,
  writeIndex,
  type Anchor,
  type Check,
  type Memory,
} from "@dubito/core";
import {
  hashAnchorDetailed,
  hashSource,
  judgeSuspects,
  refreshVerified,
  runCascade,
  unifiedDiff,
  type Complete as JudgeComplete,
  type LlmJudgement,
} from "@dubito/verify";
import {
  detectSignals,
  distill,
  llmClient,
  llmConfigFromEnv,
  readClaudeSession,
  type Complete,
  type Distilled,
  type Signal,
  type Session,
} from "@dubito/ingest";

const today = () => new Date().toISOString().slice(0, 10);
const exists = (p: string) => stat(p).then(() => true, () => false);

// ---------- init ----------

const GITIGNORE = [".memory/local/", ".memory/.index.json"];
const HOOK_CMD = "dubito-hook";
const PRE_COMMIT = `#!/bin/sh
# dubito: verifica memórias tocadas pelo commit
command -v dubito >/dev/null 2>&1 || exit 0
exec dubito verify --base HEAD
`;

export async function init(root: string): Promise<void> {
  for (const s of ["team", "local"]) await mkdir(join(root, MEMORY_DIR, s), { recursive: true });
  console.log(`ok   ${MEMORY_DIR}/{team,local}`);

  const gi = join(root, ".gitignore");
  const cur = await readFile(gi, "utf8").catch(() => "");
  const missing = GITIGNORE.filter((l) => !cur.split("\n").includes(l));
  if (missing.length) {
    await writeFile(gi, cur + (cur && !cur.endsWith("\n") ? "\n" : "") + missing.join("\n") + "\n");
    console.log(`ok   .gitignore (+${missing.join(", ")})`);
  }

  // Claude Code: PreToolUse em .claude/settings.json, sem apagar o que já existe.
  const sp = join(root, ".claude", "settings.json");
  const settings = JSON.parse(await readFile(sp, "utf8").catch(() => "{}"));
  settings.hooks ??= {};
  const pre: Array<{ matcher?: string; hooks?: Array<{ type: string; command: string }> }> = (settings.hooks.PreToolUse ??= []);
  if (!pre.some((h) => h.hooks?.some((x) => x.command === HOOK_CMD))) {
    pre.push({ matcher: "Edit|Write|MultiEdit", hooks: [{ type: "command", command: HOOK_CMD }] });
    await mkdir(join(root, ".claude"), { recursive: true });
    await writeFile(sp, JSON.stringify(settings, null, 2) + "\n");
    console.log("ok   .claude/settings.json (hook PreToolUse)");
  }

  // git pre-commit: não sobrescreve um hook existente.
  const gitHooks = join(root, ".git", "hooks");
  if (await exists(gitHooks)) {
    const pc = join(gitHooks, "pre-commit");
    const curPc = await readFile(pc, "utf8").catch(() => null);
    if (curPc === null) {
      await writeFile(pc, PRE_COMMIT);
      await chmod(pc, 0o755);
      console.log("ok   .git/hooks/pre-commit");
    } else if (!curPc.includes("dubito")) {
      console.warn("skip .git/hooks/pre-commit já existe; adicione: dubito verify --base HEAD");
    }
  }
  console.log("Codex: hook pre-edit ainda não suportado (vem com o parser do Codex, Fase 2).");
}

// ---------- add ----------

export interface AddOpts {
  id?: string;
  scope: string;
  text?: string;
  anchor: string[];
  check: string[];
  tag: string[];
  evidence: string[];
  confidence?: string;
}

function parseAnchor(raw: string): Anchor {
  if (/[*?]/.test(raw)) return { glob: raw };
  const [path, symbol] = raw.split("#");
  return symbol ? { path: path!, symbol } : { path: path! };
}

/** `kind:target` ou `kind:target=expect`. */
function parseCheck(raw: string): Check {
  const i = raw.indexOf(":");
  if (i < 0) throw new Error(`check inválido "${raw}" (use kind:target[=expect])`);
  const kind = CheckKind.parse(raw.slice(0, i));
  const rest = raw.slice(i + 1);
  const eq = rest.lastIndexOf("=");
  return eq > 0 ? { kind, target: rest.slice(0, eq), expect: rest.slice(eq + 1) } : { kind, target: rest };
}

async function readStdin(): Promise<string> {
  if (process.stdin.isTTY) return "";
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

/** Grava com detecção de segredo e de conflito. Devolve o caminho ou lança. */
async function write(root: string, cand: Memory, all: Memory[]): Promise<string> {
  const secrets = detectSecrets(serializeMemory(cand));
  if (secrets.length) throw new Error(`gravação recusada, possível segredo: ${secrets.join(", ")}`);
  const c = resolveConflicts(cand, all);
  if (c.overrides.length) {
    cand.meta.overrides = [...new Set([...cand.meta.overrides, ...c.overrides])];
    console.log(`conflito: ${cand.meta.id} é mais específica, entra com overrides: ${c.overrides.join(", ")}`);
  }
  if (c.suspectWith.length) {
    cand.meta.status = "suspect";
    console.warn(`conflito: ${cand.meta.id} contradiz ${c.suspectWith.join(", ")} no mesmo escopo; entra como suspect`);
  }
  return save(root, cand);
}

export async function add(root: string, typeRaw: string, o: AddOpts): Promise<void> {
  const type = MemoryType.parse(typeRaw);
  const scope = Scope.parse(o.scope);
  const body = (o.text ?? (await readStdin())).trim();
  if (!body) throw new Error("texto vazio: use --text ou mande pelo stdin");

  const anchors: Anchor[] = [];
  for (const raw of o.anchor) {
    const a = parseAnchor(raw);
    if ("path" in a) {
      const { hash, reason } = await hashAnchorDetailed(root, a.path, a.symbol);
      const label = a.symbol ? `${a.path}#${a.symbol}` : a.path;
      if (hash) a.hash = hash;
      else if (reason) console.warn(`aviso: ${label}: não foi possível calcular o hash (${reason}); âncora sem hash`);
      else console.warn(`aviso: ${label} não existe; âncora sem hash`);
    }
    anchors.push(a);
  }

  const checks = o.check.map(parseCheck);
  for (const c of checks) {
    if (c.kind !== "data") continue;
    const h = await hashSource(root, c.target);
    if (!h) console.warn(`aviso: ${c.target} não encontrado; check data sem hash`);
    else c.hash = h;
  }

  const all = await loadAll(root);
  const id = o.id ?? slugify(body.split("\n")[0]!);
  if (all.some((m) => m.meta.id === id)) throw new Error(`id "${id}" já existe; passe --id`);

  const meta = Frontmatter.parse({
    id,
    type,
    scope,
    confidence: o.confidence ? Number(o.confidence) : scope === "team" ? 0.7 : 0.5,
    anchors,
    checks,
    evidence: [
      ...o.evidence.map((ref) => ({ source: "manual" as const, ref })),
      ...(o.evidence.length ? [] : [{ source: "manual" as const, ref: `add:${today()}` }]),
    ],
    created: today(),
    tags: o.tag,
  });
  const mem: Memory = { meta, body, file: "" };
  for (const e of lint(mem)) console.warn(`lint: ${e}`);
  console.log(`criado ${relative(root, await write(root, mem, all))}`);
}

// ---------- ingest ----------

/** `~/.claude/projects/<cwd com / e . trocados por ->`. */
export function claudeProjectDir(root: string): string {
  return join(homedir(), ".claude", "projects", root.replace(/[/.]/g, "-"));
}

export function parseDuration(s: string): number {
  const m = /^(\d+)([hdw])$/.exec(s);
  if (!m) throw new Error(`duração inválida "${s}" (ex.: 12h, 7d, 2w)`);
  return Number(m[1]) * { h: 3.6e6, d: 8.64e7, w: 6.048e8 }[m[2] as "h" | "d" | "w"];
}

function toRel(root: string, p?: string): string | undefined {
  if (!p) return undefined;
  if (!isAbsolute(p)) return p;
  const r = relative(root, p);
  return r.startsWith("..") ? undefined : r;
}

/** Candidata heurística direto do sinal (sem LLM, ou quando a destilação falha). */
export function candidateFrom(root: string, s: Session, sig: Signal): Memory | null {
  const evidenceRef = `claude:${s.id}/L${sig.line}`;
  const path = toRel(root, sig.path);
  let type: Memory["meta"]["type"];
  let body: string;
  if (sig.kind === "correction" && sig.text) {
    type = "gotcha";
    body = redact(sig.text.trim().replace(/\s+/g, " ").slice(0, 400), root);
  } else if (sig.kind === "error-loop" && sig.text) {
    type = "env-fact";
    body = `O comando \`${redact(sig.text.split("\n")[0]!.slice(0, 120), root)}\` falhou repetidamente nesta base; confira a forma correta antes de rodar.`;
  } else return null;

  const meta = Frontmatter.parse({
    id: `${slugify(body, 40)}-${s.id.slice(0, 6)}`.replace(/[^a-z0-9-]/g, ""),
    type,
    scope: "local",
    confidence: 0.3,
    anchors: path ? [{ path }] : [],
    evidence: [{ source: "transcript", ref: evidenceRef, quote: sig.kind === "correction" ? body.slice(0, 160) : undefined }],
    created: today(),
    tags: ["ingest", sig.kind],
  });
  return { meta, body, file: "" };
}

/** Candidata a partir da saída do LLM (estágio 3). `null` quando o modelo descartou o sinal. */
export function candidateFromDistilled(root: string, s: Session, sig: Signal, d: Distilled): Memory | null {
  if (!d.keep || !d.type || !d.text) return null;
  const body = d.why ? `${d.text.trim()}\n\n**Por quê:** ${d.why.trim()}` : d.text.trim();
  const anchors = d.anchors.length ? d.anchors : toRel(root, sig.path) ? [{ path: toRel(root, sig.path)! }] : [];
  const meta = Frontmatter.parse({
    id: `${slugify(d.text, 40)}-${s.id.slice(0, 6)}`.replace(/[^a-z0-9-]/g, ""),
    type: d.type,
    scope: "local",
    confidence: 0.4,
    anchors,
    checks: d.checks,
    evidence: [
      { source: "transcript", ref: `claude:${s.id}/L${sig.line}`, quote: sig.text ? redact(sig.text, root).slice(0, 160) : undefined },
    ],
    created: today(),
    tags: ["ingest", sig.kind, "llm"],
  });
  return { meta, body, file: "" };
}

export interface IngestOpts {
  since: string;
  dryRun?: boolean;
  dir?: string;
  /** `anthropic|ollama[:modelo]`; padrão: `DUBITO_LLM`. */
  llm?: string;
  /** Para testes. */
  complete?: Complete;
}

export async function ingest(root: string, o: IngestOpts): Promise<void> {
  const dir = o.dir ?? claudeProjectDir(root);
  const cutoff = Date.now() - parseDuration(o.since);
  const files = await readdir(dir).catch(() => [] as string[]);
  const recent: string[] = [];
  for (const f of files.filter((f) => f.endsWith(".jsonl"))) {
    const p = join(dir, f);
    if ((await stat(p)).mtimeMs >= cutoff) recent.push(p);
  }
  if (!recent.length) {
    console.log(`nenhum transcript em ${dir} desde ${o.since}`);
    return;
  }

  const cfg = llmConfigFromEnv(o.llm ?? process.env.DUBITO_LLM);
  const complete = o.complete ?? (cfg ? llmClient(cfg) : undefined);
  let discarded = 0;
  let llmErrors = 0;

  const all = await loadAll(root);
  let created = 0;
  let reinforced = 0;
  let signals = 0;
  for (const f of recent) {
    const s = await readClaudeSession(f);
    for (const sig of detectSignals(s)) {
      signals++;
      let cand: Memory | null;
      if (complete) {
        const d = await distill(complete, s, sig, root).catch((e: Error) => {
          console.error(`llm: ${e.message}`);
          return null;
        });
        if (d && !d.keep) {
          discarded++;
          continue;
        }
        if (!d) llmErrors++;
        cand = d ? candidateFromDistilled(root, s, sig, d) : candidateFrom(root, s, sig);
      } else cand = candidateFrom(root, s, sig);
      if (!cand) continue;
      const dup = findDuplicate(cand, all);
      if (dup) {
        const next = reinforce(dup, cand);
        if (next.meta.evidence.length === dup.meta.evidence.length) continue;
        all[all.indexOf(dup)] = next;
        if (!o.dryRun) await save(root, next);
        reinforced++;
        console.log(`+evid ${dup.meta.id} (confiança ${next.meta.confidence})`);
        continue;
      }
      if (all.some((m) => m.meta.id === cand.meta.id)) continue;
      if (detectSecrets(serializeMemory(cand)).length) continue;
      if (!o.dryRun) await write(root, cand, all);
      all.push(cand);
      created++;
      console.log(`nova  ${cand.meta.type.padEnd(8)} ${cand.meta.id}`);
    }
  }
  console.log(
    `${recent.length} sessões, ${signals} sinais, ${created} novas, ${reinforced} reforçadas` +
      (complete ? `, ${discarded} descartadas pelo LLM, ${llmErrors} com fallback heurístico` : "") +
      (o.dryRun ? " (dry-run)" : ""),
  );
}

// ---------- promote ----------

export async function promoteCmd(root: string, id: string, o: { force?: boolean }): Promise<void> {
  const m = (await loadAll(root)).find((x) => x.meta.id === id);
  if (!m) throw new Error(`memória "${id}" não encontrada`);
  const why = promotionReason(m);
  if (!why && !o.force)
    throw new Error(`${id} ainda não é candidata (precisa de 2 sessões ou evidência de git); use --force`);
  const p = relative(root, await promote(root, m));
  console.log(`promovida ${id} → ${p}${why ? ` (${why})` : " (--force)"}`);
  console.log(`revise e abra o PR: git add ${p}`);
}

// ---------- gc ----------

export async function gc(root: string, o: { write?: boolean }): Promise<void> {
  const plans = planMerges(await loadAll(root));
  if (!plans.length) {
    console.log("nada para fundir");
    return;
  }
  for (const p of plans) {
    console.log(`fundir ${p.sources.map((s) => s.meta.id).join(" + ")} → ${p.merged.meta.id}`);
    if (o.write) console.log(`  gravado ${relative(root, await applyMerge(root, p))}`);
    else console.log(serializeMemory(p.merged).replace(/^/gm, "  + "));
  }
  if (!o.write) console.log("dry-run: rode com --write para gravar e gerar o diff do PR");
}

// ---------- stats ----------

export async function stats(root: string): Promise<void> {
  const all = await loadAll(root);
  const count = <K extends string>(f: (m: Memory) => K) =>
    all.reduce<Record<string, number>>((acc, m) => ((acc[f(m)] = (acc[f(m)] ?? 0) + 1), acc), {});
  const fmt = (r: Record<string, number>) => Object.entries(r).map(([k, v]) => `${k}=${v}`).join("  ") || "-";
  const verifiable = all.filter((m) => m.meta.checks.length || m.meta.anchors.some((a) => "hash" in a && a.hash));
  const verified = all.filter((m) => m.meta.verified);
  const avg = all.length ? all.reduce((s, m) => s + m.meta.confidence, 0) / all.length : 0;
  const candidates = all.filter((m) => m.meta.scope === "local" && promotionReason(m));

  console.log(`memórias     ${all.length}`);
  console.log(`status       ${fmt(count((m) => m.meta.status))}`);
  console.log(`tipo         ${fmt(count((m) => m.meta.type))}`);
  console.log(`escopo       ${fmt(count((m) => m.meta.scope))}`);
  console.log(`verificáveis ${verifiable.length}/${all.length}`);
  console.log(`verificadas  ${verified.length}/${all.length}`);
  console.log(`confiança    ${avg.toFixed(2)} (média)`);
  console.log(`promovíveis  ${candidates.map((m) => m.meta.id).join(", ") || "-"}`);
  console.log("uso (injeções do hook): ainda não registrado pelo dubito-hook");
}

// ---------- verify ----------

export interface VerifyOpts {
  base?: string;
  fix?: boolean;
  /** `true` (flag sem valor) usa `DUBITO_LLM`; string é `provider[:model]`. */
  llm?: boolean | string;
}

/** Devolve o exit code: 0 ok, 1 alguma memória stale, 2 LLM pedido mas não configurado. */
export async function verifyCmd(root: string, o: VerifyOpts, deps: { complete?: JudgeComplete } = {}): Promise<number> {
  let complete = deps.complete;
  if (o.llm && !complete) {
    const cfg = llmConfigFromEnv(typeof o.llm === "string" ? o.llm : process.env.DUBITO_LLM);
    if (!cfg) {
      console.error("dubito: --llm sem provedor; passe --llm anthropic|ollama[:modelo] ou defina DUBITO_LLM");
      return 2;
    }
    complete = llmClient(cfg);
  }

  const all = await loadAll(root);
  for (const m of all) for (const e of lint(m)) console.warn(`lint: ${e}`);
  const changed = o.base
    ? new Set(execFileSync("git", ["diff", "--name-only", `${o.base}...HEAD`], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean))
    : undefined;
  const reports = await runCascade(all, { root }, { changed });
  const judged = new Map<string, LlmJudgement>();
  if (o.llm && complete) for (const j of await judgeSuspects(reports, complete, { root })) judged.set(j.report.memory.meta.id, j);

  let stale = 0;
  for (const r of reports) {
    const j = judged.get(r.memory.meta.id);
    const final = j?.proposed?.meta.status ?? r.next;
    if (final === "stale") stale++;
    if (r.next === r.memory.meta.status && r.next === "active") continue;
    const why = r.results.find((x) => x.result.outcome === "fail")?.result.reason ?? (r.hashChanged ? "âncora ou dado mudou" : "");
    console.log(`${r.next.padEnd(8)} ${r.memory.meta.id}  ${why}`);
    if (j?.warning) console.warn(`llm: ${r.memory.meta.id}: ${j.warning}; segue suspect`);
    if (j?.verdict && j.proposed) {
      console.log(`${"llm".padEnd(8)} ${r.memory.meta.id}  ${j.verdict.verdict}: ${j.verdict.reason}`);
      if (!o.fix) {
        const abs = memoryPath(root, j.proposed);
        const current = await readFile(abs, "utf8").catch(() => "");
        console.log(unifiedDiff(relative(root, abs), current, serializeMemory(j.proposed)).trimEnd());
      }
    }
  }

  if (o.fix) {
    let fixed = 0;
    for (const r of reports) {
      const proposed = judged.get(r.memory.meta.id)?.proposed;
      if (proposed) {
        await save(root, proposed);
        fixed++;
        continue;
      }
      const rehashed = await refreshVerified(r, { root });
      if (!rehashed && r.next === r.memory.meta.status) continue;
      r.memory.meta.status = r.next;
      await save(root, r.memory);
      fixed++;
    }
    console.log(`${fixed} gravadas em .memory/`);
  }
  // O índice reflete o que está em disco: com --fix, as memórias como foram gravadas.
  await writeIndex(root, o.fix ? await loadAll(root) : all);
  console.log(`${reports.length} verificadas, ${stale} stale`);
  return stale ? 1 : 0;
}
