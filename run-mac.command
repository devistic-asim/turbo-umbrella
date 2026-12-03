#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Install Node.js from https://nodejs.org and run this file again."
  exit 1
fi
exec node server/local-server.mjs "$@"
