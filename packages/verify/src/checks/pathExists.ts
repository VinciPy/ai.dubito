import fg from "fast-glob";
import type { Verifier } from "../types.js";

export const pathExists: Verifier = async (check, { root }) => {
  const hits = await fg(check.target, { cwd: root, dot: true, onlyFiles: false });
  const want = check.expect ?? true;
  return hits.length > 0 === want
    ? { outcome: "pass" }
    : { outcome: "fail", reason: `${check.target} ${want ? "não existe mais" : "passou a existir"}` };
};
