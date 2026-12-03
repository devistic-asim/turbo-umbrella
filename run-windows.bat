@echo off
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js is required. Install it from https://nodejs.org and run this again.
  exit /b 1
)
echo Pictures will open at http://127.0.0.1:8787
echo This server only listens on this computer.
start "" http://127.0.0.1:8787
node server\local-server.mjs
