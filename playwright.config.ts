import { defineConfig, devices } from '@playwright/test';
import './common/load-env';
import { ORG as R6_ORG } from './common/orgs';

/**
 * UEP Summit release suites (R.6.0 and R.6.1). They run in the org named by TEST_ORG, else TEST_ENV
 * (ueptest | sptest), as its CRM Test Automation user (JWT): see common/orgs.ts and common/org-session.ts.
 * Start them with run-tests.cmd / run-tests.sh (common/run.mjs), which logs in first and builds the Allure report.
 */
const R6_ENGAGE_URL = R6_ORG.engageUrl;

const R60_DIR = './UEP_Summit_R.6.0/automated-tests';
const R61_DIR = './UEP_Summit_R.6.1/automated-tests';

export default defineConfig({
  testDir: '.',
  // The Salesforce Experience Cloud site renders slowly ("Loading event..."), so allow generous timeouts.
  timeout: 120_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1, // the tests change shared sandbox data; run serially
  retries: process.env.CI ? 1 : 0,
  reporter: [
    ['list'],
    ['html', { open: 'never' }],
    ['allure-playwright', {
      resultsDir: process.env.ALLURE_RESULTS_DIR ?? 'allure-results',
      environmentInfo: {
        Site: R6_ENGAGE_URL,
        Org: `${R6_ORG.label} - https://${R6_ORG.myDomainHost}`,
        Browser: 'Chromium (Desktop Chrome)',
        Stories: 'R.6.0: UEP-2396, UEP-2807, UEP-2808, UEP-1305, UEP-1308, UEP-1309, UEP-2705, UEP-2853, UEP-218, UEP-2820, '
          + 'UEP-2821, UEP-2840, UEP-2869 | R.6.1: UEP-1236, UEP-2894, UEP-2115, UEP-1579, UEP-2538, UEP-2665',
      },
    }],
  ],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    // ---- R.6.0 ----------------------------------------------------------------------------------------------------
    {
      // UEP-2807 (UEP-2396 Part A): fees linked to the payment at checkout (single, cart, free), Payment layout, data checks.
      name: 'uep-2807',
      testDir: R60_DIR,
      testMatch: /fee-payment-link\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: R6_ENGAGE_URL },
    },
    {
      // UEP-2808 (UEP-2396 Part B): fee changes refused on a paid registration (second tab), unpaid path regression.
      name: 'uep-2808',
      testDir: R60_DIR,
      testMatch: /paid-fee-lock\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: R6_ENGAGE_URL },
    },
    {
      // R.6.0 custom questions (UEP-1305, UEP-1308, UEP-1309, UEP-2705): setup checks through the API, and the
      // registration + guest steps on the R.6.0 QA event (logged out), with Salesforce checks through the API as the automation user.
      name: 'r6-questions',
      testDir: R60_DIR,
      testMatch: /question-.*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: R6_ENGAGE_URL },
    },
    {
      // R.6.0 Advancement stories (UEP-2853, UEP-218, UEP-2820, UEP-2821, UEP-2840, UEP-2869): field / layout / rule checks
      // through the API, Lightning edit forms, and the Engage site as a logged-out guest, on throwaway QAR6A events.
      name: 'r6-advancement',
      testDir: R60_DIR,
      testMatch: /uep-(2853|218|2820|2821|2840|2869)-.*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: R6_ENGAGE_URL },
    },
    // ---- R.6.1 ----------------------------------------------------------------------------------------------------
    {
      // R.6.1 Visibility Control (UEP-1236, UEP-2894): value set / field / access / page checks through the API, saves on
      // throwaway records, and the "switch off" check on the Engage site as a logged-out guest.
      name: 'r6.1-visibility',
      testDir: R61_DIR,
      testMatch: /uep-(1236|2894)-.*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: R6_ENGAGE_URL },
    },
    {
      // R.6.1 UEP-2115: donation lines show their event; BBEC Export 4 carries paid gifts only. Guest checkouts with
      // Stripe test cards on the R.6.0 DTS fixture, then data + report checks through the API.
      name: 'r6.1-donations',
      testDir: R61_DIR,
      testMatch: /uep-2115-.*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: R6_ENGAGE_URL },
    },
    {
      // R.6.1 bug fixes: UEP-1579 (EVR number on the confirmation page), UEP-2538 (check-in blocked for Cancelled /
      // Started etc., wrong-event scan), UEP-2665 (closed state of external events on list, details and feed).
      name: 'r6.1-bugs',
      testDir: R61_DIR,
      testMatch: /uep-(1579|2538|2665)-.*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: R6_ENGAGE_URL },
    },
  ],
});
