/**
 * Common login for every UEP Summit suite: the CRM Test Automation user through the OAuth 2.0 JWT bearer flow.
 * Node built-ins only, no Salesforce CLI, no password, no MFA prompt, so any machine with the repo, `npm ci` and a
 * filled-in .env runs the suites unattended. Records the suites create, edit or delete are owned / last modified by
 * that user.
 *
 * .env (see .env.example):
 *   TEST_ENV                ueptest | sptest
 *   SF_UEPTEST_USERNAME     SF_UEP_CLIENT_ID         (UEPTest automation user + connected app)
 *   SF_SPTEST_USERNAME      SF_SPTEST_CLIENT_ID      (SPTest automation user + connected app)
 *   SF_JWT_KEY_FILE         optional path to the connected app's private key (a relative path is read from the repo
 *                           root). Without it: server.key in the project folder, else .auth/server.key. Or
 *   SF_JWT_KEY              the key itself (PEM text; "\n" escapes allowed), e.g. from a CI secret
 *
 * Only node:* imports and type-only imports, so the runner can load this file through Node's type stripping.
 * Never log an access token or the key.
 */
import { createSign } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { OrgConnection } from './orgs';

export interface OrgAuth {
  instanceUrl: string;
  accessToken: string;
  username: string;
}

/** Default key location: server.key in the project folder, next to .env and run-tests.cmd (git-ignored by *.key). */
export const DEFAULT_KEY_FILE = 'server.key';
/** Where older setups kept the key; still accepted. */
const LEGACY_KEY_FILE = '.auth/server.key';

/**
 * Absolute path for a repo-relative path. The repo root is UEP_REPO_ROOT (set by the runner and playwright.config.ts),
 * so .env paths work the same whatever folder a run is started from, on Windows, macOS or Linux.
 */
export function repoPath(p: string): string {
  return path.resolve(process.env.UEP_REPO_ROOT || process.cwd(), p);
}

/** The automation username for the org: its .env variable, else the profile default. */
export function automationUsername(org: OrgConnection): string {
  return process.env[org.automation.usernameEnv]?.trim() || org.automation.defaultUsername;
}

function readPrivateKey(): string {
  const inline = process.env.SF_JWT_KEY?.trim();
  if (inline) return inline.replace(/\\n/g, '\n');
  // SF_JWT_KEY_FILE first (when set), then server.key in the project folder, then the older .auth/server.key. A path
  // from someone else's .env that does not exist on this machine falls through to the project folder's server.key.
  const configured = process.env.SF_JWT_KEY_FILE?.trim();
  const candidates = [
    ...(configured ? [configured.replace(/^~(?=$|[\\/])/, process.env.HOME || process.env.USERPROFILE || '~')] : []),
    DEFAULT_KEY_FILE,
    LEGACY_KEY_FILE,
  ].map(repoPath);
  const found = candidates.find((p) => existsSync(p));
  if (!found) {
    throw new Error(
      `Automation login: no private key. Put the server.key file from the QA lead in the project folder, next to `
      + `run-tests.cmd (${repoPath(DEFAULT_KEY_FILE)}), named exactly server.key. Looked for: ${[...new Set(candidates)].join(', ')}.`,
    );
  }
  return readFileSync(found, 'utf8');
}

const b64url = (data: string | Buffer): string => Buffer.from(data).toString('base64url');

/** A signed JWT bearer assertion (RS256) valid for 3 minutes. */
function assertion(clientId: string, username: string, audience: string, key: string): string {
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({
    iss: clientId,
    sub: username,
    aud: audience,
    exp: Math.floor(Date.now() / 1000) + 180,
  }));
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${claims}`);
  return `${header}.${claims}.${b64url(signer.sign(key))}`;
}

/**
 * Logs in as the org's automation user and returns an API session. Throws with the missing .env setting, or with
 * Salesforce's error code (e.g. invalid_grant: user not pre-authorized / wrong key / wrong client id).
 */
export async function jwtLogin(org: OrgConnection): Promise<OrgAuth> {
  const clientId = process.env[org.automation.clientIdEnv]?.trim();
  if (!clientId) {
    throw new Error(`Automation login (${org.label}): ${org.automation.clientIdEnv} is not set in .env.`);
  }
  const username = automationUsername(org);
  const loginUrl = org.automation.loginUrl.replace(/\/+$/, '');
  const res = await fetch(`${loginUrl}/services/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: assertion(clientId, username, loginUrl, readPrivateKey()),
    }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    access_token?: string; instance_url?: string; error?: string; error_description?: string;
  };
  if (!res.ok || !body.access_token || !body.instance_url) {
    throw new Error(
      `Automation login (${org.label}) as ${username} failed: HTTP ${res.status} `
      + `${body.error ?? ''} ${body.error_description ?? ''}`.trim()
      + `. Check ${org.automation.clientIdEnv}, ${org.automation.usernameEnv} and the key (SF_JWT_KEY_FILE / SF_JWT_KEY).`,
    );
  }
  return { instanceUrl: body.instance_url, accessToken: body.access_token, username };
}

/** Display name and username of the session's user (OAuth userinfo endpoint). */
export async function whoAmI(auth: OrgAuth): Promise<{ name: string; username: string }> {
  const res = await fetch(`${auth.instanceUrl.replace(/\/+$/, '')}/services/oauth2/userinfo`, {
    headers: { Authorization: `Bearer ${auth.accessToken}` },
  });
  const body = (await res.json().catch(() => ({}))) as { name?: string; preferred_username?: string };
  if (!res.ok || !body.name) throw new Error(`Could not read the logged-in user (HTTP ${res.status}).`);
  return { name: body.name, username: body.preferred_username ?? auth.username };
}

/**
 * One-time URL that opens `retPath` in Lightning logged in as this session's user. It comes from Salesforce's
 * single-access endpoint (POST /services/oauth2/singleaccess), so it carries a short-lived one-time code, never the
 * access token: browser traces and reports that record the navigation do not leak a reusable session.
 */
export async function singleAccessUrl(auth: OrgAuth, retPath: string): Promise<string> {
  const base = auth.instanceUrl.replace(/\/+$/, '');
  const res = await fetch(`${base}/services/oauth2/singleaccess`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${auth.accessToken}` },
  });
  const body = (await res.json().catch(() => ({}))) as { frontdoor_uri?: string; error?: string; error_description?: string };
  if (!res.ok || !body.frontdoor_uri) {
    throw new Error(`Lightning login as ${auth.username}: single-access URL failed: HTTP ${res.status} `
      + `${body.error ?? ''} ${body.error_description ?? ''}`.trim());
  }
  const url = new URL(body.frontdoor_uri, base);
  url.searchParams.set('retURL', retPath);
  return url.toString();
}
