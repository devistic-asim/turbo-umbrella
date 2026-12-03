@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js 18 or newer is required. Install it from https://nodejs.org/
  pause
  exit /b 1
)
start "Roz" /MIN node server\local-server.mjs 4173
ping -n 2 127.0.0.1 >nul
start "" http://127.0.0.1:4173/
echo Roz is at http://127.0.0.1:4173/
echo Close the "Roz" window to stop the server.
