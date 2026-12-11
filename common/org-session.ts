import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { test, type BrowserContext, type Page } from '@playwright/test';
import { SalesforceApi } from '../tests/support/salesforce-api';
import { ORG, lightningHost } from './orgs';
import { automationUsername, jwtLogin, repoPath, singleAccessUrl, whoAmI, type OrgAuth } from './sf-auth';

/**
 * Common Salesforce session for every UEP Summit suite: one JWT login per test worker as the CRM Test Automation user
 * of the org TEST_ENV / TEST_ORG names. Every create / edit / update / delete a suite makes goes through connectOrg(),
 * and every Lightning (staff UI) page opens through openLightning() / frontdoorUrl(), so all of it runs as that user
 * and can only ever touch that org.
 */

/** Who this run logs in as, for messages and the saved Lightning session name. Never secret. */
export const RUN_AS = automationUsername(ORG);

let session: Promise<OrgAuth> | undefined;

/**
 * The run's Salesforce session, checked to be the automation user in the TEST_ENV org. A failed login is not cached,
 * so the next caller retries.
 */
export function orgSession(): Promise<OrgAuth> {
  session ??= (async () => {
    const auth = await jwtLogin(ORG);
    assertOrgHost(auth.instanceUrl);
    await assertAutomationUser(auth);
    return auth;
  })().catch((err: unknown) => {
    session = undefined;
    throw err;
  });
  return session;
}

/** REST client for the TEST_ENV org, as the automation user. */
export async function connectOrg(): Promise<SalesforceApi> {
  return SalesforceApi.connect(await orgSession());
}

/** Throws unless the URL belongs to the TEST_ENV org. */
export function assertOrgHost(url: string): void {
  const host = new URL(url).hostname;
  if (host !== ORG.myDomainHost) {
    throw new Error(
      `Refusing to run: TEST_ENV=${ORG.key} expects ${ORG.myDomainHost}, but the login (${RUN_AS}) is in ${host}. `
      + 'Fix TEST_ENV or the automation user settings in .env.',
    );
  }
}

/** Throws unless the session's user is the org's automation user (display name, e.g. "CRM Test Automation"). */
export async function assertAutomationUser(auth: OrgAuth): Promise<void> {
  const me = await whoAmI(auth);
  if (me.name !== ORG.automation.displayName) {
    throw new Error(
      `Refusing to run: ${ORG.label} login ${me.username} is "${me.name}", not "${ORG.automation.displayName}". `
      + `Set ${ORG.automation.usernameEnv} in .env to the automation user.`,
    );
  }
}


// -------------------------------------------------------------------------------------------------
// Lightning (staff UI) login
// -------------------------------------------------------------------------------------------------

/** Lightning session saved after one login, per org and user, reused by later Lightning tests (git-ignored). */
export const LIGHTNING_STATE = repoPath(`.auth/lightning-${ORG.key}-${RUN_AS.replace(/[^\w.@-]+/g, '_')}.json`);

const LIGHTNING_ORIGIN = `https://${lightningHost()}`;
const ON_ORG_LIGHTNING = new RegExp(`^${LIGHTNING_ORIGIN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/lightning/`);

export const LIGHTNING_SKIP = `Lightning (staff UI) test: the ${ORG.label} login as ${RUN_AS} did not reach Lightning `
  + '(it asked to verify identity, or timed out). If it asks for a passkey, rerun with LIGHTNING_VERIFY=1 and '
  + 'approve it once; the session is then saved and reused by later runs.';

const verifyAllowed = (): boolean => process.env.LIGHTNING_VERIFY === '1' || process.env.R6A_LIGHTNING_VERIFY === '1';

/** One-time frontdoor URL that logs the automation user into Lightning and opens `path` (no access token in it). */
export async function frontdoorUrl(path: string): Promise<string> {
  return singleAccessUrl(await orgSession(), path);
}

/**
 * Opens a Lightning path in the TEST_ENV org as the automation user. Returns false (the caller skips) when Lightning
 * is not reached. Never works around identity verification:
 *  - a saved session for this org and user (LIGHTNING_STATE) is tried first;
 *  - otherwise a one-time frontdoor login (the automation user gets no MFA prompt);
 *  - on "Verify Your Identity" the test skips at once, or with LIGHTNING_VERIFY=1 waits up to 3 minutes for a tester
 *    to approve;
 *  - after a successful login the session is saved for the next test.
 */
export async function openLightning(page: Page, path: string): Promise<boolean> {
  const onLightning = (timeout: number) => page.waitForURL(ON_ORG_LIGHTNING, { timeout }).then(() => true, () => false);
  if (existsSync(LIGHTNING_STATE)) {
    const state = JSON.parse(readFileSync(LIGHTNING_STATE, 'utf8')) as { cookies: Parameters<BrowserContext['addCookies']>[0]; origin: string };
    if (state.origin === LIGHTNING_ORIGIN) {
      await page.context().addCookies(state.cookies);
      await page.goto(`${state.origin}${path}`);
      if (await onLightning(45_000)) return true;
    }
  }
  await page.goto(await frontdoorUrl(path));
  const verify = page.getByRole('heading', { name: 'Verify Your Identity' });
  const outcome = await Promise.race([
    onLightning(45_000).then((ok) => (ok ? 'lightning' : 'timeout')),
    verify.waitFor({ timeout: 45_000 }).then(() => 'verify', () => 'timeout'),
  ]);
  if (outcome === 'verify') {
    if (!verifyAllowed() || !(await onLightning(180_000))) return false;
  } else if (outcome !== 'lightning') {
    return false;
  }
  const { cookies } = await page.context().storageState();
  mkdirSync(dirname(LIGHTNING_STATE), { recursive: true });
  writeFileSync(LIGHTNING_STATE, JSON.stringify({ cookies, origin: new URL(page.url()).origin }));
  return true;
}

/** Skips the current test with LIGHTNING_SKIP unless the Lightning path opens. */
export async function openLightningOrSkip(page: Page, path: string): Promise<void> {
  test.skip(!(await openLightning(page, path)), LIGHTNING_SKIP);
}


// -------------------------------------------------------------------------------------------------
// Shared helpers
// -------------------------------------------------------------------------------------------------

/** The message text of a REST error body like [{"message":"…","errorCode":"…"}]. */
export function messageOf(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  const json = text.slice(text.indexOf('['));
  try {
    return (JSON.parse(json) as { message: string }[]).map((e) => e.message).join(' | ');
  } catch {
    return text;
  }
}
