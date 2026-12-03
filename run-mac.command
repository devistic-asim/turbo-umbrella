#!/bin/bash
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 18 or newer is required. Install it from https://nodejs.org/"
  exit 1
fi
echo "Starting Roz at http://127.0.0.1:4173/"
node server/local-server.mjs 4173 &
server_pid=$!
for _ in 1 2 3 4 5 6 7 8 9 10; do
  if curl -sf -o /dev/null "http://127.0.0.1:4173/"; then
    break
  fi
  sleep 0.2
done
open "http://127.0.0.1:4173/"
wait "$server_pid"
