@echo off
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js 20 or newer is required. Install it from https://nodejs.org/
  exit /b 1
)
cd /d "%~dp0"
echo Devistic Vault will listen on 127.0.0.1 port 8787 only.
node server\local-server.mjs
if errorlevel 1 pause
