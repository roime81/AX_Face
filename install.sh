#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
command -v node >/dev/null || { echo "Install Node.js 22+ first." >&2; exit 1; }
node -e 'if(Number(process.versions.node.split(".")[0])<22){console.error("Node.js 22+ required");process.exit(1)}'
command -v npm >/dev/null || { echo "Install npm first." >&2; exit 1; }
bash configure.sh
if [[ -f package-lock.json ]]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi
npm run build
if [[ "${1:-}" == "--no-start" ]]; then echo "Installation complete. Run bash start.sh to start."; exit 0; fi
exec bash start.sh
