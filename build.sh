#!/bin/sh
# One-command build: compile TypeScript and run the test suite.
set -e
cd "$(dirname "$0")"
npm install
npm test
echo "Built: dist/src/index.js"
