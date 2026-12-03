#!/bin/bash
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 20 or newer is required. Install it from https://nodejs.org/"
  exit 1
fi
echo "Devistic Vault will listen on 127.0.0.1 port 8787 only."
exec node server/local-server.mjs
