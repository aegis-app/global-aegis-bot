@echo off
rem One-command build: compile TypeScript and run the test suite.
cd /d %~dp0
call npm install
call npm test
echo Built: dist\src\index.js
