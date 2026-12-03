#!/bin/bash
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 18 or newer is required. Install it from https://nodejs.org/"
  exit 1
fi
(sleep 1 && open "http://127.0.0.1:4173/") &
exec node server/local-server.mjs
