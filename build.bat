@echo off
rem One-command build: install dependencies, compile TypeScript and run the test suite.
setlocal
cd /d "%~dp0"

call npm install
if errorlevel 1 exit /b 1

call npm test
if errorlevel 1 exit /b 1

echo Built: dist\src\index.js
endlocal
