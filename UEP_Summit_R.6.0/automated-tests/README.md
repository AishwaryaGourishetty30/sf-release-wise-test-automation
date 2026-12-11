# UEP Summit R.6.0 automated tests

Suites: UEP-2807 / UEP-2808 (UEP-2396), custom questions (UEP-1305, 1308, 1309, 2705), Advancement
(UEP-2853, 218, 2820, 2821, 2840, 2869). They run in **UEPTest** or **SPTest**.

## Set up a machine (once)

The suites log in as each org's **CRM Test Automation** user (OAuth JWT bearer flow). The login is common to every
release and lives in `common/` at the repo root (`orgs.ts`, `sf-auth.ts`, `org-session.ts`, `run.mjs`); this
folder's `sf-auth.ts` and `org.ts` re-export it. No Salesforce CLI login and no MFA prompt are needed.

1. `npm ci` and `npx playwright install chromium`
2. Copy `.env.example` to `.env` and fill in the automation user block (ask the QA lead for the values):
   `SF_UEPTEST_USERNAME`, `SF_UEP_CLIENT_ID`, `SF_SPTEST_USERNAME`, `SF_SPTEST_CLIENT_ID`.
3. Put the connected app's private key at `.auth/server.key` (git-ignored), or point `SF_JWT_KEY_FILE` at it.
   In CI, put the key text in the `SF_JWT_KEY` secret instead.
4. Set `TEST_ENV=ueptest` or `TEST_ENV=sptest` in `.env`.

## Run

```
npm run test:r6                                         # the org in TEST_ENV
npm run test:r6:ueptest                                 # or name the org
npm run test:r6:sptest
npm run test:r6 -- --project=r6-advancement             # one project
npm run test:r6 -- --grep "UEP-2840"                    # one story
npm run test:r6 -- --list                               # what would run
run-tests.cmd r6 ueptest                                # Windows, sets up the machine on first run
./run-tests.sh r6 ueptest                               # macOS / Linux
```

The runner (`common/run.mjs`) first logs in once as CRM Test Automation and **stops with the reason** if the login
fails, lands in another org, or is another user. It writes Allure results to a new `allure-results-r6-<org>-<timestamp>` folder per run. Without a
`--project` it runs all four R.6.0 projects: `uep-2807`, `uep-2808`, `r6-questions` and `r6-advancement`.

## Where the data lives

All test data is in **`test-data.ts`**:

- **Part 1, org profiles.** Each org's connection (automation user, My Domain, Engage URL) comes from
  `common/orgs.ts`; this file adds the CLI alias the fixture scripts use and the fixture event Ids its suites use.
- **Part 2, story data.** Inputs and expected results (AC wording, messages, picklist values) for every spec.

To add an org, add it to `common/orgs.ts` and its fixtures to `ORGS` here. To point a suite at a different event, change the Id there; nothing else
needs editing.

## Safety

- The suites **stop** if the login is in a different org than `TEST_ENV`, or is not CRM Test Automation.
  The `.env` `SF_ORG_ALIAS` / `BASE_URL` used by the older suites are ignored here.
- An unknown `TEST_ENV` stops the run before any test starts.
- Never commit `.env` or the key; both are git-ignored.
- Throwaway records (`QAR6A …` events, `qa.autotest+…@example.com` registrations, hidden test questions) are
  deleted after each file. Set `KEEP_TEST_DATA=1` to keep them.
- Lightning tests log in through Salesforce frontdoor with the run's session and save it in
  `.auth/lightning-<org>-<user>.json`. If Lightning ever asks to verify identity, those tests skip; with
  `LIGHTNING_VERIFY=1` they wait up to 3 minutes for someone to approve.

## Fixtures (long-lived events)

When a fixture is blank for an org, the tests that need it **skip** with a message naming the setting. Create the
missing fixture in that org (this writes to the org), then paste the printed Ids into `test-data.ts`. These scripts
still use the Salesforce CLI alias from `test-data.ts`; log it in first (for example with
`sf org login jwt --username <automation user> --client-id <client id> --jwt-key-file .auth/server.key --instance-url https://test.salesforce.com --alias Sptest`):

```
npm run r6:fixtures -- sptest questions              # questionsEventId + questionsInstanceId
npm run r6:fixtures -- sptest multilevel             # multiLevelEventId
npm run r6:fixtures -- sptest free 2027-01-15        # freeEventInstanceId
npm run r6:fixtures -- sptest checkout 2027-01-20    # dtsInstanceId + dtsTickets (orgs without a DTS-style instance)
```

| Fixture | Used by | How to get it |
|---|---|---|
| `basicTemplateEventId`, `ticketedTemplateEventId` | all Advancement suites | an existing working Engage event (cloned, never changed) |
| `questionsEventId`, `questionsInstanceId` | r6-questions | `r6:fixtures … questions` |
| `dtsInstanceId`, `dtsTickets` | uep-2807 TC-001–004, uep-2808 | an existing ticketed instance with guests, sessions, the donation step and two ticket types, or `r6:fixtures … checkout <date>` |
| `multiLevelEventId` | uep-2807 TC-006/007 | `r6:fixtures … multilevel` |
| `freeEventInstanceId` | uep-2807 TC-005 | `r6:fixtures … free <date>` |
| `uep2396DeployedAt` | uep-2807 TC-011/012 | the UTC time UEP-2396 was deployed to the org |
