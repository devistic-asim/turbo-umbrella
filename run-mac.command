#!/bin/bash
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 20 or newer is required. Install it from https://nodejs.org/ and try again."
  exit 1
fi
echo "Devistic Bookmarks will be at http://127.0.0.1:8787"
exec node server/local-server.mjs
