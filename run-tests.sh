#!/usr/bin/env bash
# =============================================================================================
#  UEP Summit automated tests - one command on macOS / Linux (Windows: run-tests.cmd, same arguments).
#
#    ./run-tests.sh                 R.6.1 suites in the org in .env TEST_ENV
#    ./run-tests.sh r6.1 sptest     R.6.1 in SPTest
#    ./run-tests.sh r6 ueptest      all R.6.0 suites
#    ./run-tests.sh all ueptest     R.6.0 + R.6.1
#    ./run-tests.sh r6.1 ueptest --headed --grep TC-003
#
#  Logs in as the CRM Test Automation user (JWT from .env), runs the tests, builds and opens the Allure report.
# =============================================================================================
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed. Install Node.js 22 LTS or newer from https://nodejs.org." >&2
  exit 2
fi
if ! node -e "process.exit(process.features.typescript ? 0 : 1)" >/dev/null 2>&1; then
  echo "Node.js 22.18 or newer is needed (found $(node --version)). Install the current LTS from https://nodejs.org." >&2
  exit 2
fi

if [ ! -f .env ]; then
  cp .env.example .env
  echo "Created .env from .env.example. Fill in SF_UEP_CLIENT_ID, SF_SPTEST_CLIENT_ID and TEST_ENV (ask the QA lead),"
  echo "put the connected app key at .auth/server.key, then run this again."
  exit 2
fi
if ! grep -Eq '^SF_JWT_KEY(_FILE)?=.' .env && [ ! -f .auth/server.key ]; then
  echo "No connected app key: put server.key at .auth/server.key (ask the QA lead), or set SF_JWT_KEY_FILE in .env." >&2
  exit 2
fi

if [ ! -d node_modules/@playwright/test ]; then
  echo "Installing packages (first run)..."
  npm ci
fi
npx playwright install chromium

exec node common/run.mjs "$@"
