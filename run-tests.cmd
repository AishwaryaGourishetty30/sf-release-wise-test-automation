@echo off
rem ============================================================================================
rem  UEP Summit automated tests - one command, any Windows machine (cmd or PowerShell).
rem
rem    run-tests.cmd                 R.6.1 suites (UEP-1236, UEP-2894, UEP-2115, UEP-1579, UEP-2538, UEP-2665) in the org in .env TEST_ENV
rem    run-tests.cmd r6.1 ueptest    same, in UEPTest
rem    run-tests.cmd r6.1 sptest     same, in SPTest
rem    run-tests.cmd r6   ueptest    all R.6.0 suites
rem    run-tests.cmd all  ueptest    R.6.0 + R.6.1
rem    run-tests.cmd uep-2115 / r6.1-bugs / r6.1-visibility   one R.6.1 group
rem    run-tests.cmd r6.1 ueptest --headed --grep TC-003      any Playwright options after the suite and org
rem  macOS / Linux: ./run-tests.sh with the same arguments.
rem
rem  Flow: checks Node + .env + key -> installs packages / browser on first run -> logs in to Salesforce as the
rem  CRM Test Automation user (JWT, no personal login, no MFA) -> creates test records -> registers on the Engage
rem  site -> deletes the test data -> builds the Allure report and opens it in the browser. No prompts.
rem  Suite, org and Playwright options all go to the common runner (common\run.mjs), which checks them.
rem ============================================================================================
setlocal
cd /d "%~dp0"

rem ---- Node.js 22.18 or newer (the runner loads TypeScript files directly) ---------------------
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install Node.js 22 LTS or newer from https://nodejs.org and open a new window.
  exit /b 2
)
node -e "process.exit(process.features.typescript ? 0 : 1)" >nul 2>nul
if errorlevel 1 (
  echo Node.js 22.18 or newer is needed ^(found:
  node --version
  echo ^). Install the current LTS from https://nodejs.org and open a new window.
  exit /b 2
)

rem ---- .env with the automation user settings ------------------------------------------------
if not exist ".env" (
  copy /y ".env.example" ".env" >nul
  echo Created .env from .env.example. Fill in SF_UEP_CLIENT_ID, SF_SPTEST_CLIENT_ID and TEST_ENV
  echo ^(ask the QA lead^), put the connected app key at .auth\server.key, then run this again.
  exit /b 2
)

rem ---- The connected app key (JWT login). Not checked when .env points elsewhere or holds the key itself.
findstr /r /c:"^SF_JWT_KEY_FILE=." /c:"^SF_JWT_KEY=." ".env" >nul 2>nul
if errorlevel 1 if not exist ".auth\server.key" (
  echo No connected app key: put server.key at .auth\server.key ^(ask the QA lead^), or set SF_JWT_KEY_FILE in .env.
  exit /b 2
)

rem ---- Packages and the Playwright browser (first run only; later runs skip quickly) ------------
if not exist "node_modules\@playwright\test" (
  echo Installing packages ^(first run^)...
  call npm ci
  if errorlevel 1 exit /b 1
)
call npx playwright install chromium
if errorlevel 1 exit /b 1

rem ---- Run: login check, tests, Allure report --------------------------------------------------
node "common\run.mjs" %*
exit /b %errorlevel%
