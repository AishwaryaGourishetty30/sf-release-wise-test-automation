# UEP Summit Events — Release-wise Test Automation

Automated Playwright tests for the Boston University UEP Summit Events app (Salesforce + Engage portal), organised by release. Each release folder also holds the manual test-case workbooks (`.xlsx`) the automated tests trace back to.

| Release | Stories covered |
|---------|-----------------|
| **R.6.0** | UEP-2396 / 2807 / 2808 (fee payment link, paid fee lock), UEP-1305 / 1308 / 1309 / 2705 (custom questions), UEP-218, UEP-2820, UEP-2821, UEP-2840, UEP-2853, UEP-2869 |
| **R.6.1** | UEP-1236, UEP-2894 (visibility control), UEP-2115 (donation / BBEC Export 4), UEP-1579, UEP-2538, UEP-2665 (bug fixes) |

## How it works

Every suite logs in to Salesforce as the **CRM Test Automation** user through the OAuth JWT bearer flow: no password, no MFA and no Salesforce CLI. The tests create throwaway records (events, Person Accounts, registrations), check fields, access and pages, register a guest on the Engage site, and then delete everything they created. Each run produces a single-file Allure report.

Supported orgs: `ueptest` and `sptest`.

## Prerequisites

- **Node.js 22.18 or newer** (LTS from https://nodejs.org)
- The connected app consumer keys and private key (`server.key`), from the QA lead

## Setup

1. Clone the repository.
2. Copy `.env.example` to `.env` and fill in `SF_UEP_CLIENT_ID`, `SF_SPTEST_CLIENT_ID` and `TEST_ENV`.
3. Put the connected app private key at `.auth/server.key`, or set `SF_JWT_KEY_FILE` / `SF_JWT_KEY` in `.env`.

`.env` and `.auth/` are git-ignored. Never commit them.

On the first run the scripts install the npm packages and Chromium for you.

## Running the tests

Windows (cmd; in PowerShell use `.\run-tests.cmd`):

```
run-tests.cmd all ueptest --headed      R.6.0 + R.6.1, browser visible
run-tests.cmd r6 ueptest                R.6.0 only
run-tests.cmd r6.1 ueptest              R.6.1 only
run-tests.cmd r6.1 sptest               R.6.1 in SPTest
run-tests.cmd r6.1 ueptest --grep "UEP-2538-TC-003"   a single test case
```

macOS / Linux: `./run-tests.sh` takes the same arguments.

Smaller groups: `uep-2115`, `r6.1-bugs`, `r6.1-visibility`. Any Playwright options (`--headed`, `--grep`, …) go after the suite and org.

Using npm directly, once packages are installed:

```
npm run test:r6
npm run test:r6.1:ueptest
npm run test:all-releases
npm run typecheck
```

### Optional `.env` settings

| Variable | Effect |
|----------|--------|
| `OPEN_REPORT=0` | Build the Allure report but don't open it |
| `KEEP_TEST_DATA=1` | Keep the test records after the run, for debugging |
| `LIGHTNING_VERIFY=1` | Wait up to 3 minutes if Lightning asks to verify identity |

## Project structure

```
common/                 Shared JWT login, org definitions and the test runner (used by every release)
UEP_Summit_R.6.0/
  automated-tests/      R.6.0 specs, page objects, API helpers (+ README)
  test-cases/           R.6.0 test-case workbooks
UEP_Summit_R.6.1/
  automated-tests/      R.6.1 specs, page objects, API helpers (+ README)
  test-cases/           R.6.1 test-case workbooks and their generator scripts
tests/                  Helpers and earlier suites reused by R.6
run-tests.cmd / .sh     One-command runners
playwright.config.ts    Playwright projects for every suite
.env.example            Settings template
```

## Reports

Each run writes `allure-report-<suite>-<org>-<timestamp>/index.html` and opens it in your browser. The Playwright HTML report is in `playwright-report/` (`npm run report`). Report folders are git-ignored.

## More detail

- [R.6.0 suites](UEP_Summit_R.6.0/automated-tests/README.md)
- [R.6.1 suites](UEP_Summit_R.6.1/automated-tests/README.md)
- [HOW-TO-RUN.txt](HOW-TO-RUN.txt)
