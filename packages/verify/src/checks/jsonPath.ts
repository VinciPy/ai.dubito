import { readFile } from "node:fs/promises";
import { OUTSIDE, clip, resolveInside } from "../confine.js";
import type { Verifier } from "../types.js";

/** target = "package.json#scripts.test"; sem expect, só checa existência. */
export const jsonPath: Verifier = async (check, { root }) => {
  const [file, path = ""] = check.target.split("#");
  const abs = await resolveInside(root, file!);
  if (!abs) return { outcome: "unknown", reason: `json-path: ${OUTSIDE} (${file})` };
  let data: unknown;
  try {
    data = JSON.parse(await readFile(abs, "utf8"));
  } catch {
    return { outcome: "fail", reason: `${file} ausente ou inválido` };
  }
  let cur: unknown = data;
  for (const key of path.split(".").filter(Boolean)) {
    if (cur === null || typeof cur !== "object" || !(key in cur))
      return { outcome: "fail", reason: `${check.target} não existe mais` };
    cur = (cur as Record<string, unknown>)[key];
  }
  if (check.expect === undefined) return { outcome: "pass" };
  return JSON.stringify(cur) === JSON.stringify(check.expect)
    ? { outcome: "pass" }
    : { outcome: "fail", reason: `${check.target} = ${clip(JSON.stringify(cur) ?? "undefined")}, esperado ${JSON.stringify(check.expect)}` };
};
