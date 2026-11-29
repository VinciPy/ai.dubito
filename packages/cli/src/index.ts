#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { Command } from "commander";
import { compileBlock, injectBlock, lint, loadAll } from "@ai-memory/core";
import { runCascade } from "@ai-memory/verify";
import { preEdit } from "./hook.js";

const root = process.cwd();
const program = new Command("ai-memory").description("Memória verificável para agentes de código");
const todo = (what: string) => () => {
  console.error(`ai-memory: "${what}" ainda não implementado`);
  process.exitCode = 2;
};

program.command("init").description("cria .memory/ e instala hooks").action(todo("init"));
program.command("ingest").option("--since <dur>", "janela", "7d").description("extrai memórias de transcripts e git").action(todo("ingest"));
program.command("add <type>").description("cria uma memória manualmente").action(todo("add"));
program.command("promote <id>").description("move de local para team").action(todo("promote"));
program.command("gc").description("funde memórias irmãs (diff para PR)").action(todo("gc"));
program.command("stats").description("métricas de uso e verificação").action(todo("stats"));

program
  .command("verify")
  .option("--base <ref>", "verifica só o que o diff desde <ref> tocou")
  .option("--llm", "usa LLM para os suspect")
  .option("--fix", "grava o diff em .memory/")
  .action(async (o: { base?: string }) => {
    const all = await loadAll(root);
    for (const m of all) for (const e of lint(m)) console.warn(`lint: ${e}`);
    const changed = o.base
      ? new Set(execFileSync("git", ["diff", "--name-only", `${o.base}...HEAD`], { encoding: "utf8" }).split("\n").filter(Boolean))
      : undefined;
    const reports = await runCascade(all, { root }, { changed });
    let stale = 0;
    for (const r of reports) {
      if (r.next === r.memory.meta.status && r.next === "active") continue;
      const why = r.results.find((x) => x.result.outcome === "fail")?.result.reason ?? (r.hashChanged ? "código ancorado mudou" : "");
      console.log(`${r.next.padEnd(8)} ${r.memory.meta.id}  ${why}`);
      if (r.next === "stale") stale++;
    }
    console.log(`${reports.length} verificadas, ${stale} stale`);
    if (stale) process.exitCode = 1;
  });

program
  .command("compile")
  .option("--budget <tokens>", "orçamento do bloco", "1500")
  .action(async (o: { budget: string }) => {
    const block = compileBlock(await loadAll(root), { budgetTokens: Number(o.budget) });
    for (const f of ["CLAUDE.md", "AGENTS.md"]) {
      const p = join(root, f);
      const cur = await readFile(p, "utf8").catch(() => "");
      await writeFile(p, injectBlock(cur, block));
      console.log(`atualizado ${f}`);
    }
  });

program
  .command("hook <event>")
  .description("entrada dos hooks do harness (stdin = JSON)")
  .action(async (event: string) => {
    if (event !== "pre-edit") return;
    const chunks: Buffer[] = [];
    for await (const c of process.stdin) chunks.push(c as Buffer);
    const out = await preEdit(Buffer.concat(chunks).toString("utf8"), root);
    if (out) process.stdout.write(out);
  });

await program.parseAsync();
