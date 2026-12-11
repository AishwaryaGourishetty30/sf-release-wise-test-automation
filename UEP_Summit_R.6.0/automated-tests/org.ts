import { test } from '@playwright/test';
import { ORG, type Fixtures } from './test-data';

/**
 * R.6.0 org plumbing. The login (CRM Test Automation user, JWT) and the Salesforce / Lightning session are common to
 * every release and live in common/org-session.ts; they are re-exported here so existing R.6.0 imports keep working.
 * This file adds only the R.6.0 fixture helpers.
 */
export {
  LIGHTNING_SKIP, LIGHTNING_STATE, RUN_AS, assertOrgHost, connectOrg, frontdoorUrl, messageOf, openLightning,
  openLightningOrSkip, orgSession,
} from '../../common/org-session';

// -------------------------------------------------------------------------------------------------
// Fixtures
// -------------------------------------------------------------------------------------------------

type FixtureKey = keyof Fixtures;

export function missingFixtures(...keys: FixtureKey[]): FixtureKey[] {
  return keys.filter((k) => !ORG.fixtures[k]);
}

/**
 * Skips the enclosing file / describe / test when the org has no such fixture yet.
 * Call at file level or inside test.describe() so every test that needs the fixture skips with a clear reason.
 */
export function skipUnlessFixtures(...keys: FixtureKey[]): void {
  const missing = missingFixtures(...keys);
  test.skip(missing.length > 0,
    `${ORG.label} has no ${missing.join(', ')} yet: create the fixture and set it in ORGS.${ORG.key}.fixtures `
    + '(UEP_Summit_R.6.0/automated-tests/test-data.ts).');
}

/** A fixture value. Throws when missing: guard the caller with skipUnlessFixtures(). */
export function fixture<K extends FixtureKey>(key: K): NonNullable<Fixtures[K]> {
  const value = ORG.fixtures[key];
  if (value === undefined || value === null || value === '') {
    throw new Error(`${ORG.label}: fixtures.${key} is not set in test-data.ts`);
  }
  return value as NonNullable<Fixtures[K]>;
}
