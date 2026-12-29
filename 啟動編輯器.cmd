@echo off
setlocal
cd /d "%~dp0"
start "" "%~dp0index.html"
node server.js
if errorlevel 1 pause
