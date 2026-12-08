#!/usr/bin/env bash
# Roteiro do docs/demo.gif: roda a CLI real num repo temporário.
set -e
CLI_JS="$(cd "$(dirname "$0")/../.." && pwd)/packages/cli/dist/index.js"
dubito() { node "$CLI_JS" "$@"; }
run() { printf '\n\033[1;32m$\033[0m %s\n' "$*"; sleep 0.8; eval "$@"; sleep 1.5; }

cd "$(mktemp -d)" && git init -q && echo '{"scripts":{"test":"vitest run"}}' > package.json
git add . && git -c user.email=d@d -c user.name=demo commit -qm init

run dubito init
run 'dubito add procedure --id test-script --scope team --text "Testes rodam com \`pnpm test\`." --check "json-path:package.json#scripts.test"'
run dubito verify
run "echo '{\"scripts\":{\"check\":\"vitest run\"}}' > package.json"
run 'dubito verify || true'
run 'dubito verify --fix || true'
run dubito stats
