import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { OUTSIDE, globInside } from "../confine.js";
import type { Verifier } from "../types.js";

/** target = "src/billing/**::: number"; expect = "present" | "absent" (padrão present). Troca por ripgrep depois. */
export const grep: Verifier = async (check, { root }) => {
  const [glob, pattern] = check.target.split("::");
  if (!glob || pattern === undefined) return { outcome: "unknown", reason: "target inválido" };
  const re = new RegExp(pattern);
  const files = await globInside(root, glob, { onlyFiles: true });
  if (!files) return { outcome: "unknown", reason: `grep: ${OUTSIDE} (${glob})` };
  let found: string | undefined;
  for (const f of files) {
    if (re.test(await readFile(join(root, f), "utf8"))) {
      found = f;
      break;
    }
  }
  const wantAbsent = check.expect === "absent";
  if (wantAbsent) return found ? { outcome: "fail", reason: `/${pattern}/ apareceu em ${found}` } : { outcome: "pass" };
  return found ? { outcome: "pass" } : { outcome: "fail", reason: `/${pattern}/ não aparece em ${glob}` };
};
