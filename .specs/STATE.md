# Project state

## Decisions

| ID | Decision | Rationale | Status | Date |
| --- | --- | --- | --- | --- |
| AD-001 | Âncora com `symbol` em arquivo TS/JS/Python tem o hash do trecho do símbolo (tree-sitter), não do arquivo; um hash gravado que ainda bate com o arquivo inteiro conta como "não mudou" | user escolheu a opção 1 ("com compatibilidade") para não gerar `suspect` falso na migração; reduz o ruído de `suspect` previsto nos riscos do design | active | 2026-12-11 |
| AD-002 | Parse de símbolos usa `web-tree-sitter` (WASM) com as gramáticas `.wasm` dos pacotes `tree-sitter-typescript`, `tree-sitter-javascript`, `tree-sitter-python` | user escolheu WASM: instala sem toolchain nativa em qualquer SO | active | 2026-12-11 |
| AD-003 | Mudanças de plano feitas durante as correções da feature `symbol-tree-sitter` aprovadas, incluindo a quebra única dos hashes de símbolo gravados antes de 2428f3b: hash do símbolo = sha256 do trecho sem comentários (nós do tree-sitter) e sem espaços, com indentação preservada em Python; AC 8 mantém o espaço entre palavras na assinatura; AC 13 `null` quando a gramática falha; AC 15 fallback só com símbolo existente | pergunta: "Você aprova essas mudanças e a quebra única dos hashes?"; resposta do usuário: "aprovo as mudanças" | active | 2026-12-11 |
