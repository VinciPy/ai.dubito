# Project state

## Decisions

| ID | Decision | Rationale | Status | Date |
| --- | --- | --- | --- | --- |
| AD-001 | Âncora com `symbol` em arquivo TS/JS/Python tem o hash do trecho do símbolo (tree-sitter), não do arquivo; um hash gravado que ainda bate com o arquivo inteiro conta como "não mudou" | user escolheu a opção 1 ("com compatibilidade") para não gerar `suspect` falso na migração; reduz o ruído de `suspect` previsto nos riscos do design | active | 2026-12-11 |
| AD-002 | Parse de símbolos usa `web-tree-sitter` (WASM) com as gramáticas `.wasm` dos pacotes `tree-sitter-typescript`, `tree-sitter-javascript`, `tree-sitter-python` | user escolheu WASM: instala sem toolchain nativa em qualquer SO | active | 2026-12-11 |
