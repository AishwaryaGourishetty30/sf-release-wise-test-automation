import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { request, type APIRequestContext } from '@playwright/test';
import path from 'node:path';

/** Saved Salesforce browser session (optional fallback login; the R.6 suites log in with the JWT token instead). */
const ADMIN_STORAGE_STATE = path.join(__dirname, '..', '.auth', 'admin.json');

export interface Auth {
  instanceUrl: string;
  accessToken: string;
}

const SF_ID = /^[a-zA-Z0-9]{15,18}$/;

/** Guards values interpolated into SOQL. Only Salesforce record ids are ever interpolated. */
export function assertSfId(id: string): string {
  if (!SF_ID.test(id)) throw new Error(`Not a Salesforce record id: "${id}"`);
  return id;
}

/**
 * Thin Salesforce REST client used to seed test data (parent Event + Instance, preconditions)
 * and to verify persisted values. The behaviour under test is still driven through the browser.
 *
 * Auth, in order of preference:
 *  1. SF_INSTANCE_URL + SF_ACCESS_TOKEN
 *  2. the My Domain `sid` cookie saved at .auth/admin.json by an earlier browser login with
 *     SF_USERNAME / SF_PASSWORD (works as a bearer token when the user has "API Enabled")
 *  3. SF_ORG_ALIAS via the Salesforce CLI (Salesforce CLI session)
 */
export class SalesforceApi {
  private constructor(private readonly api: APIRequestContext) {}

  static async connect(auth: Auth = resolveAuth()): Promise<SalesforceApi> {
    const { instanceUrl, accessToken } = auth;
    const version = process.env.SF_API_VERSION ?? 'v62.0';
    const api = await request.newContext({
      baseURL: `${instanceUrl.replace(/\/+$/, '')}/services/data/${version}/`,
      extraHTTPHeaders: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    });
    return new SalesforceApi(api);
  }

  async create(sobject: string, fields: Record<string, unknown>): Promise<string> {
    const res = await this.api.post(`sobjects/${sobject}/`, { data: fields });
    if (!res.ok()) throw new Error(`Create ${sobject} failed: ${res.status()} ${await res.text()}`);
    return ((await res.json()) as { id: string }).id;
  }

  async update(sobject: string, id: string, fields: Record<string, unknown>): Promise<void> {
    const res = await this.api.patch(`sobjects/${sobject}/${assertSfId(id)}`, { data: fields });
    if (!res.ok()) throw new Error(`Update ${sobject} ${id} failed: ${res.status()} ${await res.text()}`);
  }

  async get<T>(sobject: string, id: string, fields: readonly string[]): Promise<T> {
    const res = await this.api.get(`sobjects/${sobject}/${assertSfId(id)}`, { params: { fields: fields.join(',') } });
    if (!res.ok()) throw new Error(`Read ${sobject} ${id} failed: ${res.status()} ${await res.text()}`);
    return (await res.json()) as T;
  }

  /** SOQL query; `tooling` runs it against the Tooling API (metadata such as CustomField). */
  async query<T>(soql: string, tooling = false): Promise<T[]> {
    const res = await this.api.get(tooling ? 'tooling/query/' : 'query/', { params: { q: soql } });
    if (!res.ok()) throw new Error(`Query failed: ${res.status()} ${await res.text()}\n${soql}`);
    return ((await res.json()) as { records: T[] }).records;
  }

  async describe(sobject: string): Promise<{ fields: { name: string; restrictedPicklist: boolean; picklistValues: { value: string; active: boolean }[] }[] }> {
    const res = await this.api.get(`sobjects/${sobject}/describe`);
    if (!res.ok()) throw new Error(`Describe ${sobject} failed: ${res.status()} ${await res.text()}`);
    return res.json();
  }

  /** GET on any path under /services/data/<version>/ (e.g. ui-api/...), returning the parsed JSON. */
  async getRaw(path: string): Promise<unknown> {
    const res = await this.api.get(path);
    if (!res.ok()) throw new Error(`GET ${path} failed: ${res.status()} ${await res.text()}`);
    return res.json();
  }

  /**
   * POST on any path under /services/data/<version>/, returning the parsed JSON. Used to run a report with run-time
   * filters (analytics/reports/<id>), which does not save anything to the report.
   */
  async postRaw(path: string, data: unknown): Promise<unknown> {
    const res = await this.api.post(path, { data });
    if (!res.ok()) throw new Error(`POST ${path} failed: ${res.status()} ${await res.text()}`);
    return res.json();
  }

  /** For `SELECT COUNT() FROM ...` queries. */
  async count(soql: string): Promise<number> {
    const res = await this.api.get('query/', { params: { q: soql } });
    if (!res.ok()) throw new Error(`Count query failed: ${res.status()} ${await res.text()}\n${soql}`);
    return ((await res.json()) as { totalSize: number }).totalSize;
  }

  /** Deletes a record; one that is already gone (404) is not an error. */
  async delete(sobject: string, id: string): Promise<void> {
    const res = await this.api.delete(`sobjects/${sobject}/${assertSfId(id)}`);
    if (!res.ok() && res.status() !== 404) {
      throw new Error(`Delete ${sobject} ${id} failed: ${res.status()} ${await res.text()}`);
    }
  }

  async dispose(): Promise<void> {
    await this.api.dispose();
  }
}

function resolveAuth(): Auth {
  if (process.env.SF_INSTANCE_URL && process.env.SF_ACCESS_TOKEN) {
    return { instanceUrl: process.env.SF_INSTANCE_URL, accessToken: process.env.SF_ACCESS_TOKEN };
  }
  const fromLogin = authFromStorageState();
  if (fromLogin) return fromLogin;
  if (process.env.SF_ORG_ALIAS) return authFromCli(process.env.SF_ORG_ALIAS);
  throw new Error(
    'No Salesforce API credentials. Run the sf-setup project (logs in with SF_USERNAME/SF_PASSWORD), '
    + 'or set SF_ORG_ALIAS, or SF_INSTANCE_URL + SF_ACCESS_TOKEN.',
  );
}

/** Reads the My Domain `sid` cookie from the saved admin session. */
function authFromStorageState(): Auth | null {
  if (!existsSync(ADMIN_STORAGE_STATE) || !process.env.SF_BASE_URL) return null;
  const host = new URL(process.env.SF_BASE_URL).hostname;
  const state = JSON.parse(readFileSync(ADMIN_STORAGE_STATE, 'utf8')) as {
    cookies: { name: string; value: string; domain: string }[];
  };
  const sid = state.cookies.find((c) => c.name === 'sid' && c.domain.replace(/^\./, '') === host);
  return sid ? { instanceUrl: `https://${host}`, accessToken: sid.value } : null;
}

export function authFromCli(alias: string): Auth {
  // FORCE_COLOR is set for Playwright workers; without overriding it the CLI wraps its JSON in ANSI codes.
  const sf = <T>(cmd: string): T => JSON.parse(execSync(`sf ${cmd} -o ${alias} --json`, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
  })).result as T;
  const { instanceUrl } = sf<{ instanceUrl: string }>('org display');
  const { accessToken } = sf<{ accessToken: string }>('org auth show-access-token');
  return { instanceUrl, accessToken };
}
