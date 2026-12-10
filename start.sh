#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
if [[ ! -d node_modules || ! -f dist/index.html ]]; then echo "Run bash install.sh first to install and build AX Face." >&2; exit 1; fi
node scripts/setup.js prepare
exec npm start
