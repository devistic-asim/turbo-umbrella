#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is required. Install it from https://nodejs.org and run this again."
  exit 1
fi
echo "Pictures will open at http://127.0.0.1:8787"
echo "This server only listens on this computer."
(sleep 1 && open "http://127.0.0.1:8787") >/dev/null 2>&1 &
exec node server/local-server.mjs
