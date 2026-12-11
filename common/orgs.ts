/**
 * Common org profiles for every UEP Summit release suite (R.6.0, R.6.1, ...): which Salesforce org a run uses and how
 * the CRM Test Automation user logs in to it. Release-specific data (fixture record Ids, story data) stays in the
 * release folder; this file holds only what the login and the runner need.
 *
 * Choosing the org: TEST_ORG (set by the runner) wins over TEST_ENV (in .env). Default ueptest. Any other value stops
 * the run before a test starts, so a typo never runs against the default org.
 *
 * This file has no imports, so the runner (.mjs) can load it through Node's type stripping.
 */

export type OrgKey = 'ueptest' | 'sptest';

export interface OrgConnection {
  key: OrgKey;
  label: string;
  /**
   * The CRM Test Automation user (System Administrator in both sandboxes). Logs in with the OAuth 2.0 JWT bearer flow
   * (common/sf-auth.ts): no password, no MFA prompt, no Salesforce CLI. Values come from .env, never from code.
   */
  automation: {
    /** Salesforce display name of the automation user. The runner refuses to start when the login is someone else. */
    displayName: string;
    /** .env variable holding the automation username (falls back to defaultUsername). */
    usernameEnv: string;
    defaultUsername: string;
    /** .env variable holding the connected app's consumer key (client id). */
    clientIdEnv: string;
    /** OAuth login host for the JWT audience and token endpoint (sandboxes: https://test.salesforce.com). */
    loginUrl: string;
  };
  /** The org's My Domain host; a run stops if the login lands on any other host. */
  myDomainHost: string;
  /** Public Engage site, with a trailing slash (registration and event pages are relative to it). */
  engageUrl: string;
  /** Instance Time Zone picklist value for throwaway instances. */
  timeZone: string;
}

const AUTOMATION_DISPLAY_NAME = 'CRM Test Automation';

export const ORG_CONNECTIONS: Record<OrgKey, OrgConnection> = {
  ueptest: {
    key: 'ueptest',
    label: 'UEPTest',
    automation: {
      displayName: AUTOMATION_DISPLAY_NAME,
      usernameEnv: 'SF_UEPTEST_USERNAME',
      defaultUsername: 'automation_sp@bu.edu.ueptest',
      clientIdEnv: 'SF_UEP_CLIENT_ID',
      loginUrl: 'https://test.salesforce.com',
    },
    myDomainHost: 'bostonuniversity-b--ueptest.sandbox.my.salesforce.com',
    engageUrl: 'https://bostonuniversity-b--ueptest.sandbox.my.site.com/engage/',
    timeZone: 'Eastern Standard Time (America/Panama)',
  },
  sptest: {
    key: 'sptest',
    label: 'SPTest',
    automation: {
      displayName: AUTOMATION_DISPLAY_NAME,
      usernameEnv: 'SF_SPTEST_USERNAME',
      defaultUsername: 'automation_sp@bu.edu.sptest',
      clientIdEnv: 'SF_SPTEST_CLIENT_ID',
      loginUrl: 'https://test.salesforce.com',
    },
    myDomainHost: 'bostonuniversity-b--sptest.sandbox.my.salesforce.com',
    engageUrl: 'https://bostonuniversity-b--sptest.sandbox.my.site.com/engage/',
    timeZone: 'Eastern Standard Time (America/Panama)',
  },
};

export const ORG_KEYS = Object.keys(ORG_CONNECTIONS) as OrgKey[];

export function isOrgKey(value: string | undefined): value is OrgKey {
  return value !== undefined && Object.hasOwn(ORG_CONNECTIONS, value.trim().toLowerCase());
}

/** TEST_ORG, else TEST_ENV, else ueptest. Blank values count as unset. Throws on an unknown org. */
export function resolveOrgKey(
  value: string | undefined = process.env.TEST_ORG?.trim() || process.env.TEST_ENV?.trim() || undefined,
): OrgKey {
  const key = (value ?? 'ueptest').trim().toLowerCase();
  if (!isOrgKey(key)) {
    throw new Error(`TEST_ENV/TEST_ORG="${value}" is not a known org. Use one of: ${ORG_KEYS.join(', ')}.`);
  }
  return key;
}

/** The org this run uses. */
export const ORG: OrgConnection = ORG_CONNECTIONS[resolveOrgKey()];

/** Lightning host of the org (My Domain host with .lightning.force.com). */
export const lightningHost = (org: Pick<OrgConnection, 'myDomainHost'> = ORG): string =>
  org.myDomainHost.replace(/\.my\.salesforce\.com$/, '.lightning.force.com');
