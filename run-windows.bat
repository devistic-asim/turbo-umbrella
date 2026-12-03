@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js 20 or newer is required. Install it from https://nodejs.org/ and try again.
  exit /b 1
)
echo Devistic Bookmarks will be at http://127.0.0.1:8787
node server\local-server.mjs
