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

# A downloaded or copied .env often arrives as .env.txt or env: use it under the right name.
for f in .env.txt env env.txt; do
  if [ ! -f .env ] && [ -f "$f" ]; then mv "$f" .env && echo "Renamed $f to .env"; fi
done
if [ ! -f .env ]; then
  echo "No .env settings file in this folder. Put the .env file from the QA lead here, next to run-tests.sh," >&2
  echo "named exactly .env (not .env.txt), then run this again." >&2
  exit 2
fi
# The connected app key (JWT login): server.key next to this file. A copy saved as server.key.txt is renamed.
if [ ! -f server.key ] && [ -f server.key.txt ]; then mv server.key.txt server.key && echo "Renamed server.key.txt to server.key"; fi
if ! grep -Eq '^SF_JWT_KEY(_FILE)?=.' .env && [ ! -f server.key ] && [ ! -f .auth/server.key ]; then
  echo "No login key: put the server.key file from the QA lead in this folder, next to run-tests.sh," >&2
  echo "named exactly server.key (not server.key.txt), then run this again." >&2
  exit 2
fi

if [ ! -d node_modules/@playwright/test ]; then
  echo "Installing packages (first run)..."
  npm ci
fi
npx playwright install chromium

exec node common/run.mjs "$@"
