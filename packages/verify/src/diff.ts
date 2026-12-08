/**
 * Diff unificado de linhas (LCS) com um único hunk do arquivo inteiro. Os arquivos de
 * memória são pequenos, então não vale uma dependência. Texto igual → "".
 */
export function unifiedDiff(path: string, a: string, b: string): string {
  if (a === b) return "";
  const lines0 = (t: string) => (t === "" ? [] : t.replace(/\n$/, "").split("\n"));
  const x = lines0(a);
  const y = lines0(b);
  const L = Array.from({ length: x.length + 1 }, () => new Array<number>(y.length + 1).fill(0));
  for (let i = x.length - 1; i >= 0; i--)
    for (let j = y.length - 1; j >= 0; j--) L[i]![j] = x[i] === y[j] ? L[i + 1]![j + 1]! + 1 : Math.max(L[i + 1]![j]!, L[i]![j + 1]!);
  const lines: string[] = [];
  let i = 0;
  let j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) (lines.push(` ${x[i]}`), i++, j++);
    else if (i < x.length && (j >= y.length || L[i + 1]![j]! >= L[i]![j + 1]!)) lines.push(`-${x[i++]}`);
    else lines.push(`+${y[j++]}`);
  }
  return [`--- ${path}`, `+++ ${path}`, `@@ -${x.length ? 1 : 0},${x.length} +${y.length ? 1 : 0},${y.length} @@`, ...lines].join("\n") + "\n";
}
