//! Hook pre-edit do ai.memory.
//!
//! Lê o JSON do PreToolUse no stdin e o índice `.memory/.index.json` (gerado pelo TS em
//! `@ai-memory/core`), e devolve até 5 memórias / 400 tokens como contexto adicional.
//! Nunca bloqueia a edição: qualquer erro termina com saída vazia e código 0.

use serde::Deserialize;
use std::collections::HashSet;
use std::io::Read;
use std::path::{Component, Path, PathBuf};

const INDEX_VERSION: u32 = 1;
const MAX_MEMORIES: usize = 5;
const MAX_TOKENS: usize = 400;

#[derive(Deserialize, Default)]
struct HookInput {
    #[serde(default)]
    tool_input: Option<ToolInput>,
    #[serde(default)]
    cwd: Option<String>,
}

#[derive(Deserialize, Default)]
struct ToolInput {
    #[serde(default)]
    file_path: Option<String>,
}

#[derive(Deserialize)]
struct MemoryIndex {
    version: u32,
    entries: Vec<Entry>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Entry {
    id: String,
    scope: String,
    #[serde(default)]
    verified_at: String,
    #[serde(default)]
    overrides: Vec<String>,
    anchors: Vec<Anchor>,
    line: String,
    tokens: usize,
}

#[derive(Deserialize)]
#[serde(untagged)]
enum Anchor {
    Glob { glob: String },
    Path { path: String, #[serde(default)] symbol: Option<String> },
}

/// Especificidade: símbolo > path > glob (memórias globais não entram no índice).
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Specificity {
    Glob = 1,
    Path = 2,
    Symbol = 3,
}

fn main() {
    if let Some(out) = run() {
        print!("{out}");
    }
}

fn run() -> Option<String> {
    let mut stdin = String::new();
    std::io::stdin().read_to_string(&mut stdin).ok()?;
    let input: HookInput = serde_json::from_str(&stdin).ok()?;
    let fp = input.tool_input?.file_path?;

    let root = std::env::current_dir().ok()?;
    let base = input.cwd.map(PathBuf::from).unwrap_or_else(|| root.clone());
    let path = to_relative(&base, Path::new(&fp))?;

    let raw = std::fs::read(root.join(".memory").join(".index.json")).ok()?;
    let index: MemoryIndex = serde_json::from_slice(&raw).ok()?;
    if index.version != INDEX_VERSION {
        return None;
    }

    let picked = resolve_for_path(&index.entries, &path);
    let mut lines = Vec::new();
    let mut used = 0;
    for e in picked.into_iter().take(MAX_MEMORIES) {
        if used + e.tokens > MAX_TOKENS {
            break;
        }
        lines.push(e.line.as_str());
        used += e.tokens;
    }
    if lines.is_empty() {
        return None;
    }
    // TODO: registrar injeção para a métrica de uso.
    let out = serde_json::json!({
        "hookSpecificOutput": {
            "hookEventName": "PreToolUse",
            "additionalContext": format!("Memórias do projeto para {path}:\n{}", lines.join("\n")),
        }
    });
    Some(out.to_string())
}

/// Equivalente a `isAbsolute(fp) ? relative(cwd, fp) : fp`, com separador `/`.
fn to_relative(base: &Path, fp: &Path) -> Option<String> {
    if !fp.is_absolute() {
        return Some(fp.to_string_lossy().replace('\\', "/"));
    }
    let b: Vec<Component> = base.components().collect();
    let f: Vec<Component> = fp.components().collect();
    let common = b.iter().zip(&f).take_while(|(x, y)| x == y).count();
    let mut parts: Vec<String> = std::iter::repeat("..".to_string()).take(b.len() - common).collect();
    parts.extend(f[common..].iter().map(|c| c.as_os_str().to_string_lossy().into_owned()));
    Some(parts.join("/"))
}

fn anchor_match(a: &Anchor, path: &str) -> Option<Specificity> {
    match a {
        Anchor::Glob { glob } => glob_match(glob, path).then_some(Specificity::Glob),
        Anchor::Path { path: p, symbol } if p == path => {
            Some(if symbol.is_some() { Specificity::Symbol } else { Specificity::Path })
        }
        Anchor::Path { .. } => None,
    }
}

/// Mesma ordem de `resolveForPath` no TS: especificidade > team > verificada mais recente.
fn resolve_for_path<'a>(entries: &'a [Entry], path: &str) -> Vec<&'a Entry> {
    let mut applicable: Vec<(&Entry, Specificity)> = entries
        .iter()
        .filter_map(|e| e.anchors.iter().filter_map(|a| anchor_match(a, path)).max().map(|s| (e, s)))
        .collect();
    let hidden: HashSet<&str> =
        applicable.iter().flat_map(|(e, _)| e.overrides.iter().map(String::as_str)).collect();
    applicable.retain(|(e, _)| !hidden.contains(e.id.as_str()));
    applicable.sort_by(|(a, sa), (b, sb)| {
        sb.cmp(sa)
            .then_with(|| (b.scope == "team").cmp(&(a.scope == "team")))
            .then_with(|| b.verified_at.cmp(&a.verified_at))
    });
    applicable.into_iter().map(|(e, _)| e).collect()
}

/// Glob mínimo idêntico a `globToRegExp` do core: `**/` e `**` casam qualquer coisa, `*` não cruza `/`.
fn glob_match(glob: &str, path: &str) -> bool {
    #[derive(Clone, Copy)]
    enum Tok {
        Any,
        Star,
        Lit(char),
    }
    let g: Vec<char> = glob.chars().collect();
    let mut toks = Vec::new();
    let mut i = 0;
    while i < g.len() {
        if g[i] == '*' && g.get(i + 1) == Some(&'*') {
            toks.push(Tok::Any);
            i += if g.get(i + 2) == Some(&'/') { 3 } else { 2 };
        } else if g[i] == '*' {
            toks.push(Tok::Star);
            i += 1;
        } else {
            toks.push(Tok::Lit(g[i]));
            i += 1;
        }
    }
    let p: Vec<char> = path.chars().collect();

    fn go(t: &[Tok], p: &[char]) -> bool {
        match t.first() {
            None => p.is_empty(),
            Some(Tok::Lit(c)) => p.first() == Some(c) && go(&t[1..], &p[1..]),
            Some(Tok::Any) => (0..=p.len()).any(|k| go(&t[1..], &p[k..])),
            Some(Tok::Star) => {
                let max = p.iter().position(|&c| c == '/').unwrap_or(p.len());
                (0..=max).any(|k| go(&t[1..], &p[k..]))
            }
        }
    }
    go(&toks, &p)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(id: &str, scope: &str, anchors: Vec<Anchor>) -> Entry {
        Entry {
            id: id.into(),
            scope: scope.into(),
            verified_at: String::new(),
            overrides: vec![],
            anchors,
            line: format!("- {id}"),
            tokens: 2,
        }
    }

    #[test]
    fn glob_semantics() {
        assert!(glob_match("src/billing/**", "src/billing/a/b.ts"));
        assert!(glob_match("**/*.ts", "a.ts"));
        assert!(glob_match("src/*.ts", "src/a.ts"));
        assert!(!glob_match("src/*.ts", "src/x/a.ts"));
        assert!(!glob_match("src/billing/**", "src/other.ts"));
    }

    #[test]
    fn precedence_and_overrides() {
        let mut general = entry("general", "team", vec![Anchor::Glob { glob: "src/**".into() }]);
        let specific = entry("specific", "local", vec![Anchor::Path { path: "src/a.ts".into(), symbol: None }]);
        let mut exc = entry("exc", "local", vec![Anchor::Glob { glob: "src/**".into() }]);
        exc.overrides = vec!["general".into()];
        general.verified_at = "2026-01-01".into();
        let all = vec![general, specific, exc];
        let ids: Vec<&str> = resolve_for_path(&all, "src/a.ts").iter().map(|e| e.id.as_str()).collect();
        assert_eq!(ids, ["specific", "exc"]);
    }

    #[test]
    fn relative_paths() {
        assert_eq!(to_relative(Path::new("/repo"), Path::new("/repo/src/a.ts")).unwrap(), "src/a.ts");
        assert_eq!(to_relative(Path::new("/repo"), Path::new("src/a.ts")).unwrap(), "src/a.ts");
    }
}
