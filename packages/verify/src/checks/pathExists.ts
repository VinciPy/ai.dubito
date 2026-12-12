import { OUTSIDE, globInside } from "../confine.js";
import type { Verifier } from "../types.js";

export const pathExists: Verifier = async (check, { root }) => {
  const hits = await globInside(root, check.target, { onlyFiles: false });
  if (!hits) return { outcome: "unknown", reason: `path-exists: ${OUTSIDE} (${check.target})` };
  const want = check.expect ?? true;
  return hits.length > 0 === want
    ? { outcome: "pass" }
    : { outcome: "fail", reason: `${check.target} ${want ? "não existe mais" : "passou a existir"}` };
};
