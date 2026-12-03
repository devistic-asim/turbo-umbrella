@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js is required. Install it from https://nodejs.org/ and try again.
  exit /b 1
)
echo Starting Pet Pics at http://127.0.0.1:4173/
start "" cmd /c "timeout /t 1 /nobreak >nul & start http://127.0.0.1:4173/"
node server\local-server.mjs
