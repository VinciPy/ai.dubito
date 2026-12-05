import { describe, expect, it } from "vitest";
import { Frontmatter, type Memory } from "./schema.js";
import { detectSecrets, findDuplicate, planMerges, promotionReason, redact, reinforce, resolveConflicts, slugify } from "./write.js";

const mem = (id: string, body: string, extra: Record<string, unknown> = {}): Memory => ({
  meta: Frontmatter.parse({ id, type: "convention", scope: "local", created: "2026-12-01", ...extra }),
  body,
  file: "",
});

describe("write", () => {
  it("slugify", () => expect(slugify("Não use `number` para dinheiro!")).toBe("nao-use-number-para-dinheiro"));

  it("detecta e remove segredos", () => {
    expect(detectSecrets("token: ghp_" + "a1".repeat(20))).not.toEqual([]);
    expect(detectSecrets("use Money em vez de number")).toEqual([]);
    expect(redact("veja /home/fulano/x e AKIAABCDEFGHIJKLMNOP")).toBe("veja ~/x e [REDACTED]");
  });

  it("conflito: mais específica vira overrides, mesmo nível vira suspect", () => {
    const global = mem("jest", "testes usam jest no repo", { status: "active", anchors: [{ glob: "packages/**" }] });
    const local = mem("vitest", "testes não usam jest, usam vitest no repo", { anchors: [{ path: "packages/web/a.ts" }] });
    expect(resolveConflicts(local, [global]).overrides).toEqual(["jest"]);
    const same = mem("v2", "testes não usam jest no repo", { anchors: [{ glob: "packages/**" }] });
    expect(resolveConflicts(same, [global]).suspectWith).toEqual(["jest"]);
  });

  it("dedup reforça confiança e soma evidência", () => {
    const a = mem("a", "rode pnpm test com filtro", { confidence: 0.3, evidence: [{ source: "transcript", ref: "claude:s1/L1" }] });
    const b = mem("b", "rode pnpm test com filtro sempre", { evidence: [{ source: "transcript", ref: "claude:s2/L9" }] });
    expect(findDuplicate(b, [a])).toBe(a);
    const r = reinforce(a, b);
    expect(r.meta.confidence).toBe(0.4);
    expect(promotionReason(r)).toBe("2 sessões");
    expect(promotionReason(a)).toBeNull();
  });

  it("gc funde irmãs do mesmo diretório", () => {
    const x = mem("x", "valores em centavos usam Money", { anchors: [{ path: "src/billing/a.ts" }] });
    const y = mem("y", "valores em centavos usam Money sempre", { anchors: [{ path: "src/billing/b.ts" }], scope: "team" });
    const [p] = planMerges([x, y]);
    expect(p!.merged.meta.anchors).toEqual([{ glob: "src/billing/**" }]);
    expect(p!.merged.meta.supersedes).toEqual(["x", "y"]);
    expect(p!.merged.meta.scope).toBe("local");
  });
});
