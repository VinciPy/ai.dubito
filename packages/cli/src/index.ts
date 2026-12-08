#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Command } from "commander";
import { compileBlock, injectBlock, loadAll, writeIndex } from "@ai-memory/core";
import { add, gc, ingest, init, promoteCmd, stats, verifyCmd, type AddOpts, type IngestOpts, type VerifyOpts } from "./commands.js";

const root = process.cwd();
const program = new Command("ai-memory").description("Memória verificável para agentes de código");
const collect = (v: string, acc: string[]) => [...acc, v];
const run =
  <A extends unknown[]>(fn: (...a: A) => Promise<void>) =>
  async (...a: A) => {
    try {
      await fn(...a);
    } catch (e) {
      console.error(`ai-memory: ${(e as Error).message}`);
      process.exitCode = 2;
    }
  };

program.command("init").description("cria .memory/ e instala hooks").action(run(() => init(root)));
program
  .command("ingest")
  .option("--since <dur>", "janela (12h, 7d, 2w)", "7d")
  .option("--dir <path>", "pasta dos transcripts (padrão: ~/.claude/projects/<repo>)")
  .option("--dry-run", "só mostra o que seria gravado")
  .option("--llm <provider[:model]>", "destila com LLM: anthropic | ollama (padrão: $AI_MEMORY_LLM)")
  .description("extrai memórias de transcripts e git")
  .action(run((o: IngestOpts) => ingest(root, o)));
program
  .command("add <type>")
  .description("cria uma memória manualmente (texto por --text ou stdin)")
  .option("--id <slug>", "id estável (padrão: slug do texto)")
  .option("--scope <scope>", "team | local", "local")
  .option("--text <md>", "corpo da memória")
  .option("--anchor <path|glob>", "path[#símbolo] ou glob; repetível", collect, [])
  .option("--check <kind:target[=expect]>", "verificador; repetível", collect, [])
  .option("--tag <tag>", "repetível", collect, [])
  .option("--evidence <ref>", "referência manual; repetível", collect, [])
  .option("--confidence <0..1>")
  .action(run((type: string, o: AddOpts) => add(root, type, o)));
program
  .command("promote <id>")
  .option("--force", "promove mesmo sem 2 sessões ou evidência de git")
  .description("move de local para team")
  .action(run((id: string, o: { force?: boolean }) => promoteCmd(root, id, o)));
program
  .command("gc")
  .option("--write", "grava a fusão (sem isso, só mostra)")
  .description("funde memórias irmãs (diff para PR)")
  .action(run((o: { write?: boolean }) => gc(root, o)));
program.command("stats").description("métricas de uso e verificação").action(run(() => stats(root)));

program
  .command("verify")
  .option("--base <ref>", "verifica só o que o diff desde <ref> tocou")
  .option("--llm [provider[:model]]", "julga os suspect com LLM: anthropic | ollama (padrão: $AI_MEMORY_LLM)")
  .option("--fix", "grava o diff em .memory/")
  .action(
    run(async (o: VerifyOpts) => {
      process.exitCode = await verifyCmd(root, o);
    }),
  );

program
  .command("compile")
  .option("--budget <tokens>", "orçamento do bloco", "1500")
  .action(async (o: { budget: string }) => {
    const all = await loadAll(root);
    await writeIndex(root, all);
    const block = compileBlock(all, { budgetTokens: Number(o.budget) });
    for (const f of ["CLAUDE.md", "AGENTS.md"]) {
      const p = join(root, f);
      const cur = await readFile(p, "utf8").catch(() => "");
      await writeFile(p, injectBlock(cur, block));
      console.log(`atualizado ${f}`);
    }
  });

program
  .command("index")
  .description("gera .memory/.index.json, lido pelo binário ai-memory-hook (crates/hook)")
  .action(async () => {
    console.log(`atualizado ${await writeIndex(root, await loadAll(root))}`);
  });

await program.parseAsync();
