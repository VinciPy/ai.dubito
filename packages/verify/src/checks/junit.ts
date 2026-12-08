/** Linha da tabela `source` gerada a partir de um relatório JUnit XML. */
export interface JUnitRow {
  run: string;
  suite: string;
  classname: string;
  name: string;
  file: string | null;
  time: number | null;
  failed: number;
  error: number;
  skipped: number;
  status: "passed" | "failed" | "error" | "skipped";
}

export const JUNIT_COLUMNS: Record<keyof JUnitRow, string> = {
  run: "VARCHAR",
  suite: "VARCHAR",
  classname: "VARCHAR",
  name: "VARCHAR",
  file: "VARCHAR",
  time: "DOUBLE",
  failed: "INTEGER",
  error: "INTEGER",
  skipped: "INTEGER",
  status: "VARCHAR",
};

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unescape = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENT[e] ?? m),
  );

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) out[m[1]!] = unescape(m[3] ?? m[4] ?? "");
  return out;
}

/**
 * Converte JUnit XML (formatos de pytest, Jest, Maven Surefire, Go etc.) em linhas,
 * uma por <testcase>. `run` identifica o arquivo, para agregar vários relatórios de CI.
 */
export function parseJUnit(xml: string, run: string): JUnitRow[] {
  const src = xml.replace(/<!--[\s\S]*?-->/g, "").replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "");
  const rows: JUnitRow[] = [];
  const suites: string[] = [];
  const re = /<(\/?)(testsuite|testcase)\b([^>]*?)(\/?)>|<\/testcase>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const [, close, tag, rawAttrs = "", selfClose] = m;
    if (tag === "testsuite") {
      if (close) suites.pop();
      else if (!selfClose) suites.push(attrs(rawAttrs).name ?? "");
      continue;
    }
    if (tag !== "testcase" || close) continue;
    const a = attrs(rawAttrs);
    let inner = "";
    if (!selfClose) {
      const end = src.indexOf("</testcase>", re.lastIndex);
      inner = end < 0 ? "" : src.slice(re.lastIndex, end);
      if (end >= 0) re.lastIndex = end + "</testcase>".length;
    }
    const failed = /<failure\b/.test(inner) ? 1 : 0;
    const error = /<error\b/.test(inner) ? 1 : 0;
    const skipped = /<skipped\b/.test(inner) ? 1 : 0;
    const time = a.time !== undefined && a.time !== "" ? Number(a.time) : NaN;
    rows.push({
      run,
      suite: suites.at(-1) ?? "",
      classname: a.classname ?? "",
      name: a.name ?? "",
      file: a.file ?? null,
      time: Number.isFinite(time) ? time : null,
      failed,
      error,
      skipped,
      status: failed ? "failed" : error ? "error" : skipped ? "skipped" : "passed",
    });
  }
  return rows;
}
