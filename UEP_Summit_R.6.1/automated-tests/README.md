# UEP Summit R.6.1 automated tests

Suites: Visibility Control, **UEP-1236** (Visibility Groups on the Person Account) and **UEP-2894** (visibility
fields on Events, Dates, Sessions and Ticket Types); Advancement, **UEP-2115** (donation lines show their event, BBEC
Export 4 carries paid gifts only); bug fixes **UEP-1579** (EVR number on the confirmation page), **UEP-2538** (check-in
status rules, wrong-event scan) and **UEP-2665** (closed state of external events). Test cases: `../test-cases/*.xlsx`.

## Run (any machine: Windows, macOS, Linux)

```
cd /d "<path to the project folder>"          (macOS / Linux: cd "<path>" and ./run-tests.sh instead of run-tests.cmd)
run-tests.cmd                         R.6.1 suites, org from TEST_ENV in .env
run-tests.cmd r6.1 ueptest            R.6.1 suites in UEPTest
run-tests.cmd r6.1 sptest             R.6.1 suites in SPTest
run-tests.cmd r6.1-visibility ueptest UEP-1236, UEP-2894 only
run-tests.cmd uep-2115 ueptest        UEP-2115 only
run-tests.cmd r6.1-bugs ueptest       UEP-1579, UEP-2538, UEP-2665
run-tests.cmd r6 ueptest              all R.6.0 suites
run-tests.cmd all ueptest             R.6.0 + R.6.1
run-tests.cmd r6.1 ueptest --headed --grep TC-003     any Playwright options after the suite and org
```

In **PowerShell**, put `.\` in front of the script name: `.\run-tests.cmd r6.1 ueptest --headed` (PowerShell doesn't
run scripts from the current folder without it; cmd does).

Without the script (packages already installed), from any folder:
`node common/run.mjs r6.1 ueptest`, `node UEP_Summit_R.6.1/automated-tests/run.mjs sptest`, or
`npm run test:r6.1`, `npm run test:r6.1:ueptest`, `npm run test:r6.1:sptest`.

One command runs the whole flow end to end:

1. checks Node.js, `.env` and the key; on the first run installs the packages (`npm ci`) and the Chromium browser;
2. logs in to Salesforce as **CRM Test Automation** (the org's automation user, `automation_sp@bu.edu.<org>`,
   JWT from `.env`). Nobody's own login is used, and there is no MFA prompt. It stops with the reason if the login
   fails, lands in the wrong org, or is not CRM Test Automation;
3. creates throwaway test records (`QAR6A …` events with a date, a session and a ticket type, test Person Accounts,
   registrations) and edits / updates them, all **as CRM Test Automation**: API calls use its JWT session and staff
   pages (Lightning, check-in) open through a one-time frontdoor login as that user;
4. checks the fields, access and pages, then **registers a guest** for a test event on the Engage site and checks
   the registration in Salesforce;
5. deletes all the test data;
6. builds the Allure report as one file, `allure-report-r61-<org>-<timestamp>\index.html`, and **opens it in the
   default browser**. The window returns as soon as the run ends: nothing to press, no report server left running.

Options (in `.env` or for one run): `OPEN_REPORT=0` builds the report without opening it, `KEEP_TEST_DATA=1` keeps
the test data.

## Login (common to every release)

The login lives in `common/` at the repo root and is shared by R.6.0, R.6.1 and later releases:

| File | What |
|---|---|
| `common/orgs.ts` | Org profiles (UEPTest, SPTest): My Domain, Engage URL, automation user settings. `TEST_ENV` / `TEST_ORG` picks one |
| `common/sf-auth.ts` | JWT bearer login as CRM Test Automation, who-am-I check, one-time Lightning frontdoor URL |
| `common/org-session.ts` | `connectOrg()` (REST client), `frontdoorUrl()` / `openLightning()` (staff UI), org and user guards |
| `common/run.mjs` | The runner behind `run-tests.cmd`, `run-tests.sh` and the npm scripts |
| `common/load-env.ts` | Loads `.env` from the repo root for `playwright.config.ts` |

Nothing in it is tied to one machine: paths in `.env` (like `SF_JWT_KEY_FILE`) are read from the repo root, and the
runner works from any folder. Record Ids are not hard-coded in the R.6.1 specs: UEP-1579 and UEP-2538 find Joe's
Winter Alumni Receptions event, its date and his TEST2538 records by name in the run's org, and skip where they
don't exist.

## Set up a new machine (once)

1. Install **Node.js 22.18 or newer** (https://nodejs.org). No Java, no Salesforce CLI needed.
2. Copy the project folder from the share. Use the whole folder, not just `UEP_Summit_R.6.1`: the suites use
   `common`, `UEP_Summit_R.6.0`, `tests/support` and the root config files.
3. Run `run-tests.cmd` (or `./run-tests.sh`) once. It creates `.env` from `.env.example` and stops. Fill in
   `SF_UEP_CLIENT_ID`, `SF_SPTEST_CLIENT_ID` and `TEST_ENV` (ask the QA lead).
4. Get the connected app key `server.key` from the QA lead and save it as `.auth/server.key` in the project folder,
   or point `SF_JWT_KEY_FILE` in `.env` at it (absolute, or relative to the project folder). In CI, put the key
   text in `SF_JWT_KEY` instead.
5. Run the script again.

## Sharing the folder

Copy everything **except** these (each machine makes its own):
`node_modules\`, `.env`, `.auth\`, `*.key`, `test-results\`, `playwright-report\`, `allure-results*\`, `allure-report*\`.
Never put `.env` or `server.key` in the shared folder. They hold the automation user's credentials. Hand them
over directly.

## Files

| File | What |
|---|---|
| `run.mjs` | R.6.1 entry point to the common runner (`node UEP_Summit_R.6.1/automated-tests/run.mjs [org]`) |
| `test-data.ts` | AC wording word for word: the 25 Visibility Groups, field labels, help text, descriptions, page / permission-set names |
| `visibility.api.ts` | API helper: value set, FieldPermissions, Lightning record page sections, layouts, registrations, throwaway records + cleanup (built on the R.6.0 `AdvancementApi`) |
| `registration.page.ts` | Guest registration on the Engage site (clicks through the steps the event uses) |
| `uep-1236-person-visibility-groups.spec.ts` | 11 tests: value set, Contact / Person Account fields, access, Event Visibility section, saving values |
| `uep-2894-visibility-control-fields.spec.ts` | 14 tests: 5 fields, Enforce Visibility default, access, page placement, saving values, "switch off" on /engage as a guest (listing, form, full registration with a visibility-tagged session) |
| `donation.api.ts` | UEP-2115: donation lines, registrations, payments; runs Export 4 / Donation Missing Event Name through the Analytics API (run-time filters, nothing saved) |
| `uep-2115-donation-event-export4.spec.ts` | 10 tests: abandoned gift (event on the line, amount change, left off Export 4), paid gift (on Export 4 with amount / fund / payment / registrant / event), Export 4 filters + columns, back-fill data, Missing Event report |
| `uep-1579-confirmation-registration-number.spec.ts` + `uep1579-confirmation.page.ts`, `uep1579.api.ts`, `test-data-1579.ts` | 4 tests: EVR number per date / per guest on the confirmation page (multi-level Winter event, free and paid single-date events) |
| `uep-2538-checkin-status-rules.spec.ts` + `checkin-2538.page.ts`, `checkin-2538.api.ts`, `test-data-2538.ts` | 15 tests: staff + kiosk check-in allowed / blocked statuses (UI and server), tags, ordering, date line, wrong-event code, Undo. Throwaway registrations on Winter Alumni Receptions (found by name) |
| `uep-2665-external-event-closed.spec.ts` + `uep-2665-external.api.ts`, `test-data-2665.ts` | 23 tests: external event closed rules on list, calendar, details page and feed; capacity never closes; new-tab link; own events unchanged. Throwaway QAR6A 2665 events dated relative to now |
| `../test-cases/make_sheet_uep1579.py`, `make_sheet_uep2538.py`, `make_sheet_uep2665.py` | Rebuild those three workbooks |
| `../test-cases/make_sheet_uep2115.py` | Rebuilds the UEP-2115 workbook (`python make_sheet_uep2115.py .`) |
| `../test-cases/make_sheets_r61.py` | Rebuilds the two workbooks (`python make_sheets_r61.py .`) |

## Notes

- A suite **skips** with "not deployed in this org" when the fields are missing (SPTest as of 2026-11-30).
- Test data: `QAR6A …` events, `AutoTest R61` Person Accounts and `qa.autotest+…@example.com` registrations, all
  deleted after each file.
- UEP-2894-TC-005 expects **no** event with Enforce Visibility checked. Update it once the enforcement stories
  (UEP-2895, UEP-1498, UEP-1237) are tested in the same org.
- UEP-2115 uses the R.6.0 ticketed checkout fixture (`dtsInstanceId`). In UEPTest that is now *QA R6 Ticketed Checkout*
  on 2027-06-30 (DTS S-000054 closed on 2026-11-30). When it closes, run `npm run r6:fixtures -- ueptest checkout <date>`
  and paste the new Ids into `UEP_Summit_R.6.0/automated-tests/test-data.ts`.
- Export 4 is saved with "modified YESTERDAY" filters; UEP-2115 widens those three at run time so a gift made today shows.
