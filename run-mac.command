#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is required. Install it from https://nodejs.org/ and try again."
  exit 1
fi
echo "Starting Pet Pics at http://127.0.0.1:4173/"
(sleep 0.5 && open "http://127.0.0.1:4173/") &
exec node server/local-server.mjs
