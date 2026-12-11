import { execSync } from 'node:child_process';
import { defineConfig, devices } from '@playwright/test';
import './common/load-env';
import { ADMIN_STORAGE_STATE } from './tests/support/env';
import { ORG as R6_ORG } from './common/orgs';

/**
 * Release suites (R.6.0, R.6.1, ...) run in the org named by TEST_ORG, else TEST_ENV (ueptest | sptest), as its
 * CRM Test Automation user (JWT): see common/orgs.ts and common/org-session.ts.
 */
const R6_ENGAGE_URL = R6_ORG.engageUrl;

/** Engage portal used by the UEP-1495 suite. */
const ENGAGE_URL = process.env.BASE_URL ?? 'https://bostonuniversity-b--ueptest.sandbox.my.site.com/engage/';

// UEP-1493 defaults: the org URL comes from the CLI alias and registration happens on the Engage portal.
// Skipped for R.6.0 runs (the runner sets TEST_ORG): they log in as the automation user, not the CLI alias.
if (!process.env.SF_BASE_URL && process.env.SF_ORG_ALIAS && !process.env.TEST_ORG) {
  try {
    process.env.SF_BASE_URL = JSON.parse(execSync(`sf org display -o ${process.env.SF_ORG_ALIAS} --json`, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
    })).result.instanceUrl;
  } catch {
    // Leave unset; the UEP-1493 suite skips with a message naming SF_BASE_URL.
  }
}
process.env.REGISTRATION_URL ??= ENGAGE_URL;

/** Salesforce org (My Domain) used by the UEP-1493 admin tests. */
const SF_BASE_URL = process.env.SF_BASE_URL;

export default defineConfig({
  testDir: './tests',
  // The Salesforce Experience Cloud site renders slowly ("Loading event..."), so allow generous timeouts.
  timeout: 120_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1, // admin tests mutate shared sandbox data; run serially
  retries: process.env.CI ? 1 : 0,
  reporter: [
    ['list'],
    ['html', { open: 'never' }],
    ['allure-playwright', {
      resultsDir: process.env.ALLURE_RESULTS_DIR ?? 'allure-results',
      environmentInfo: {
        // A TEST_ORG run (common/run.mjs) reports the release org; other runs keep the .env site and org.
        Site: process.env.TEST_ORG ? R6_ENGAGE_URL : ENGAGE_URL,
        Org: process.env.TEST_ORG ? `${R6_ORG.label} - https://${R6_ORG.myDomainHost}` : (SF_BASE_URL ?? 'not set'),
        Browser: 'Chromium (Desktop Chrome)',
        Stories: 'UEP-1495, UEP-1493, UEP-2663, UEP-1509, UEP-2701, UEP-2614, UEP-1566, UEP-210, UEP-1637, UEP-2730, UEP-2715, UEP-2396, UEP-2807, UEP-2808, UEP-1305, UEP-1308, UEP-1309, UEP-2705, UEP-2853, UEP-218, UEP-2820, UEP-2821, UEP-2840, UEP-2869, UEP-1236, UEP-2894, UEP-2115, UEP-1579, UEP-2538, UEP-2665',
      },
    }],
  ],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      // UEP-1495: registrant-facing tests on the Engage portal.
      name: 'chromium',
      testMatch: /uep-1495[\/].*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: ENGAGE_URL },
    },
    {
      // UEP-2663: guest checkout on the Engage portal + Salesforce API checks (CLI session).
      name: 'uep-2663',
      testMatch: /uep-2663[\/].*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: ENGAGE_URL },
    },
    {
      // UEP-2701: Cash App Pay guest checkout on the Engage portal + Salesforce API checks (CLI session).
      name: 'uep-2701',
      testMatch: /uep-2701[\/].*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: ENGAGE_URL },
    },
    {
      // UEP-2614: rich text in the Event Short Listing Description on the public event cards (logged out),
      // with throwaway Events created through the Salesforce CLI session.
      name: 'uep-2614',
      testMatch: /uep-2614[\/].*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: ENGAGE_URL },
    },
    {
      // UEP-1566: guest fees, fee allocation and capacity on the long-lived QA multi-level event (logged out),
      // with Salesforce checks through the CLI session.
      name: 'uep-1566',
      testMatch: /uep-1566[\/].*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: ENGAGE_URL },
    },
    {
      // UEP-210 / UEP-1637: registration cancellation (My Registration + cancel page) and its cascade, on live QA events.
      name: 'uep-210',
      testMatch: /uep-210[\/].*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: ENGAGE_URL },
    },
    {
      // UEP-2730: instance Location Type Override picklist + event format on cards, filter and details (logged out),
      // with throwaway Events created through the Salesforce CLI session.
      name: 'uep-2730',
      testMatch: /uep-2730[\/].*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: ENGAGE_URL },
    },
    {
      // UEP-2715: guest registrations get their own token and working Cancel / My Registration / Parking Pass links.
      name: 'uep-2715',
      testMatch: /uep-2715[\/].*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: ENGAGE_URL },
    },
    {
      // UEP-2807 (UEP-2396 Part A): fees linked to the payment at checkout (single, cart, free), Payment layout, data checks.
      name: 'uep-2807',
      testDir: './UEP_Summit_R.6.0/automated-tests',
      testMatch: /fee-payment-link\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: R6_ENGAGE_URL },
    },
    {
      // UEP-2808 (UEP-2396 Part B): fee changes refused on a paid registration (second tab), unpaid path regression.
      name: 'uep-2808',
      testDir: './UEP_Summit_R.6.0/automated-tests',
      testMatch: /paid-fee-lock\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: R6_ENGAGE_URL },
    },
    {
      // R.6.0 custom questions (UEP-1305, UEP-1308, UEP-1309, UEP-2705): setup checks through the API, and the
      // registration + guest steps on the R.6.0 QA event (logged out), with Salesforce checks through the API as the automation user.
      name: 'r6-questions',
      testDir: './UEP_Summit_R.6.0/automated-tests',
      testMatch: /question-.*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: R6_ENGAGE_URL },
    },
    {
      // R.6.0 Advancement stories (UEP-2853, UEP-218, UEP-2820, UEP-2821, UEP-2840, UEP-2869): field / layout / rule checks
      // through the API, Lightning edit forms (CLI frontdoor), and the Engage site as a logged-out guest, on throwaway QAR6A events.
      name: 'r6-advancement',
      testDir: './UEP_Summit_R.6.0/automated-tests',
      testMatch: /uep-(2853|218|2820|2821|2840|2869)-.*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: R6_ENGAGE_URL },
    },
    {
      // R.6.1 Visibility Control (UEP-1236, UEP-2894): value set / field / access / page checks through the API, saves on
      // throwaway records, and the "switch off" check on the Engage site as a logged-out guest. Same org + login as R.6.0.
      name: 'r6.1-visibility',
      testDir: './UEP_Summit_R.6.1/automated-tests',
      testMatch: /uep-(1236|2894)-.*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: R6_ENGAGE_URL },
    },
    {
      // R.6.1 UEP-2115: donation lines show their event; BBEC Export 4 carries paid gifts only. Guest checkouts with
      // Stripe test cards on the R.6.0 DTS fixture, then data + report checks through the API. Same org + login as R.6.0.
      name: 'r6.1-donations',
      testDir: './UEP_Summit_R.6.1/automated-tests',
      testMatch: /uep-2115-.*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: R6_ENGAGE_URL },
    },
    {
      // R.6.1 bug fixes: UEP-1579 (EVR number on the confirmation page), UEP-2538 (check-in blocked for Cancelled /
      // Started etc., wrong-event scan), UEP-2665 (closed state of external events on list, details and feed).
      name: 'r6.1-bugs',
      testDir: './UEP_Summit_R.6.1/automated-tests',
      testMatch: /uep-(1579|2538|2665)-.*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: R6_ENGAGE_URL },
    },
    {
      // UEP-1509: spots-remaining indicator on throwaway Events created through the Salesforce CLI session.
      name: 'uep-1509',
      testMatch: /uep-1509[\/].*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: ENGAGE_URL },
    },
    {
      // Logs into Salesforce once (SF_USERNAME / SF_PASSWORD) and saves .auth/admin.json.
      name: 'sf-setup',
      testMatch: /auth\.setup\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: SF_BASE_URL },
    },
    {
      // UEP-1493: Session capacity / date-time / location. Admin pages reuse the saved login;
      // registrant pages open their own anonymous contexts on REGISTRATION_URL.
      name: 'uep-1493',
      testMatch: /uep-1493-sessions\.spec\.ts/,
      dependencies: ['sf-setup'],
      use: { ...devices['Desktop Chrome'], baseURL: SF_BASE_URL, storageState: ADMIN_STORAGE_STATE },
    },
  ],
});
