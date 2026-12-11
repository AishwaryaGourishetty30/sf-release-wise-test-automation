import path from 'node:path';

/** Saved Salesforce admin session, written by tests/auth.setup.ts and reused by the UEP-1493 project. */
export const ADMIN_STORAGE_STATE = path.join(__dirname, '..', '..', '.auth', 'admin.json');

/**
 * Env vars the UEP-1493 suite needs. SF_BASE_URL is the org's My Domain URL (https://<domain>.my.salesforce.com);
 * playwright.config.ts derives it from SF_ORG_ALIAS when unset. Login uses SF_USERNAME + SF_PASSWORD, or the
 * Salesforce CLI session for SF_ORG_ALIAS. REGISTRATION_URL falls back to BASE_URL.
 */
export function missingUep1493Env(): string[] {
  const missing: string[] = [];
  if (!process.env.SF_BASE_URL) missing.push('SF_BASE_URL');
  if (!usePasswordLogin() && !process.env.SF_ORG_ALIAS) missing.push('SF_USERNAME + SF_PASSWORD (or SF_ORG_ALIAS)');
  if (!process.env.REGISTRATION_URL) missing.push('REGISTRATION_URL');
  return missing;
}

/** True when username/password login is configured; otherwise login goes through the CLI alias. */
export function usePasswordLogin(): boolean {
  return Boolean(process.env.SF_USERNAME && process.env.SF_PASSWORD);
}

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}. Copy .env.example to .env and fill it in.`);
  return value;
}

/** Salesforce org URL without a trailing slash. */
export function sfBaseUrl(): string {
  return requireEnv('SF_BASE_URL').replace(/\/+$/, '');
}

/** Public registration site URL, always with a trailing slash so relative paths resolve under it. */
export function registrationUrl(): string {
  return requireEnv('REGISTRATION_URL').replace(/\/*$/, '/');
}
