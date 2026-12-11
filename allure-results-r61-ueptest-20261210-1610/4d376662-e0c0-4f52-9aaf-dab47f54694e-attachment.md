# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: ..\UEP_Summit_R.6.1\automated-tests\uep-2894-visibility-control-fields.spec.ts >> UEP-2894 switch off works as today (Engage, logged-out guest) @ui >> UEP-2894-TC-012 An event with visibility groups but Enforce Visibility unchecked is listed on /engage/events for a guest
- Location: UEP_Summit_R.6.1\automated-tests\uep-2894-visibility-control-fields.spec.ts:186:7

# Error details

```
Error: Create Summit_Events__c failed: 400 [{"message":"Unable to create/update fields: Multi_Level_Registration_URL__c. Please check the security settings of this field and verify that it is read/write for your profile or permission set.","errorCode":"INVALID_FIELD_FOR_INSERT_UPDATE","fields":["Multi_Level_Registration_URL__c"]}]
```

# Test source

```ts
  1   | import { execSync } from 'node:child_process';
  2   | import { existsSync, readFileSync } from 'node:fs';
  3   | import { request, type APIRequestContext } from '@playwright/test';
  4   | import { ADMIN_STORAGE_STATE } from './env';
  5   | 
  6   | export interface Auth {
  7   |   instanceUrl: string;
  8   |   accessToken: string;
  9   | }
  10  | 
  11  | const SF_ID = /^[a-zA-Z0-9]{15,18}$/;
  12  | 
  13  | /** Guards values interpolated into SOQL. Only Salesforce record ids are ever interpolated. */
  14  | export function assertSfId(id: string): string {
  15  |   if (!SF_ID.test(id)) throw new Error(`Not a Salesforce record id: "${id}"`);
  16  |   return id;
  17  | }
  18  | 
  19  | /**
  20  |  * Thin Salesforce REST client used to seed test data (parent Event + Instance, preconditions)
  21  |  * and to verify persisted values. The behaviour under test is still driven through the browser.
  22  |  *
  23  |  * Auth, in order of preference:
  24  |  *  1. SF_INSTANCE_URL + SF_ACCESS_TOKEN
  25  |  *  2. the My Domain `sid` cookie saved by tests/auth.setup.ts after logging in with
  26  |  *     SF_USERNAME / SF_PASSWORD (works as a bearer token when the user has "API Enabled")
  27  |  *  3. SF_ORG_ALIAS via the Salesforce CLI (same mechanism as the UEP-1495 suite)
  28  |  */
  29  | export class SalesforceApi {
  30  |   private constructor(private readonly api: APIRequestContext) {}
  31  | 
  32  |   static async connect(auth: Auth = resolveAuth()): Promise<SalesforceApi> {
  33  |     const { instanceUrl, accessToken } = auth;
  34  |     const version = process.env.SF_API_VERSION ?? 'v62.0';
  35  |     const api = await request.newContext({
  36  |       baseURL: `${instanceUrl.replace(/\/+$/, '')}/services/data/${version}/`,
  37  |       extraHTTPHeaders: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
  38  |     });
  39  |     return new SalesforceApi(api);
  40  |   }
  41  | 
  42  |   async create(sobject: string, fields: Record<string, unknown>): Promise<string> {
  43  |     const res = await this.api.post(`sobjects/${sobject}/`, { data: fields });
> 44  |     if (!res.ok()) throw new Error(`Create ${sobject} failed: ${res.status()} ${await res.text()}`);
      |                          ^ Error: Create Summit_Events__c failed: 400 [{"message":"Unable to create/update fields: Multi_Level_Registration_URL__c. Please check the security settings of this field and verify that it is read/write for your profile or permission set.","errorCode":"INVALID_FIELD_FOR_INSERT_UPDATE","fields":["Multi_Level_Registration_URL__c"]}]
  45  |     return ((await res.json()) as { id: string }).id;
  46  |   }
  47  | 
  48  |   async update(sobject: string, id: string, fields: Record<string, unknown>): Promise<void> {
  49  |     const res = await this.api.patch(`sobjects/${sobject}/${assertSfId(id)}`, { data: fields });
  50  |     if (!res.ok()) throw new Error(`Update ${sobject} ${id} failed: ${res.status()} ${await res.text()}`);
  51  |   }
  52  | 
  53  |   async get<T>(sobject: string, id: string, fields: readonly string[]): Promise<T> {
  54  |     const res = await this.api.get(`sobjects/${sobject}/${assertSfId(id)}`, { params: { fields: fields.join(',') } });
  55  |     if (!res.ok()) throw new Error(`Read ${sobject} ${id} failed: ${res.status()} ${await res.text()}`);
  56  |     return (await res.json()) as T;
  57  |   }
  58  | 
  59  |   /** SOQL query; `tooling` runs it against the Tooling API (metadata such as CustomField). */
  60  |   async query<T>(soql: string, tooling = false): Promise<T[]> {
  61  |     const res = await this.api.get(tooling ? 'tooling/query/' : 'query/', { params: { q: soql } });
  62  |     if (!res.ok()) throw new Error(`Query failed: ${res.status()} ${await res.text()}\n${soql}`);
  63  |     return ((await res.json()) as { records: T[] }).records;
  64  |   }
  65  | 
  66  |   async describe(sobject: string): Promise<{ fields: { name: string; restrictedPicklist: boolean; picklistValues: { value: string; active: boolean }[] }[] }> {
  67  |     const res = await this.api.get(`sobjects/${sobject}/describe`);
  68  |     if (!res.ok()) throw new Error(`Describe ${sobject} failed: ${res.status()} ${await res.text()}`);
  69  |     return res.json();
  70  |   }
  71  | 
  72  |   /** GET on any path under /services/data/<version>/ (e.g. ui-api/...), returning the parsed JSON. */
  73  |   async getRaw(path: string): Promise<unknown> {
  74  |     const res = await this.api.get(path);
  75  |     if (!res.ok()) throw new Error(`GET ${path} failed: ${res.status()} ${await res.text()}`);
  76  |     return res.json();
  77  |   }
  78  | 
  79  |   /**
  80  |    * POST on any path under /services/data/<version>/, returning the parsed JSON. Used to run a report with run-time
  81  |    * filters (analytics/reports/<id>), which does not save anything to the report.
  82  |    */
  83  |   async postRaw(path: string, data: unknown): Promise<unknown> {
  84  |     const res = await this.api.post(path, { data });
  85  |     if (!res.ok()) throw new Error(`POST ${path} failed: ${res.status()} ${await res.text()}`);
  86  |     return res.json();
  87  |   }
  88  | 
  89  |   /** For `SELECT COUNT() FROM ...` queries. */
  90  |   async count(soql: string): Promise<number> {
  91  |     const res = await this.api.get('query/', { params: { q: soql } });
  92  |     if (!res.ok()) throw new Error(`Count query failed: ${res.status()} ${await res.text()}\n${soql}`);
  93  |     return ((await res.json()) as { totalSize: number }).totalSize;
  94  |   }
  95  | 
  96  |   /** Deletes a record; one that is already gone (404) is not an error. */
  97  |   async delete(sobject: string, id: string): Promise<void> {
  98  |     const res = await this.api.delete(`sobjects/${sobject}/${assertSfId(id)}`);
  99  |     if (!res.ok() && res.status() !== 404) {
  100 |       throw new Error(`Delete ${sobject} ${id} failed: ${res.status()} ${await res.text()}`);
  101 |     }
  102 |   }
  103 | 
  104 |   async dispose(): Promise<void> {
  105 |     await this.api.dispose();
  106 |   }
  107 | }
  108 | 
  109 | function resolveAuth(): Auth {
  110 |   if (process.env.SF_INSTANCE_URL && process.env.SF_ACCESS_TOKEN) {
  111 |     return { instanceUrl: process.env.SF_INSTANCE_URL, accessToken: process.env.SF_ACCESS_TOKEN };
  112 |   }
  113 |   const fromLogin = authFromStorageState();
  114 |   if (fromLogin) return fromLogin;
  115 |   if (process.env.SF_ORG_ALIAS) return authFromCli(process.env.SF_ORG_ALIAS);
  116 |   throw new Error(
  117 |     'No Salesforce API credentials. Run the sf-setup project (logs in with SF_USERNAME/SF_PASSWORD), '
  118 |     + 'or set SF_ORG_ALIAS, or SF_INSTANCE_URL + SF_ACCESS_TOKEN.',
  119 |   );
  120 | }
  121 | 
  122 | /** Reads the My Domain `sid` cookie from the saved admin session. */
  123 | function authFromStorageState(): Auth | null {
  124 |   if (!existsSync(ADMIN_STORAGE_STATE) || !process.env.SF_BASE_URL) return null;
  125 |   const host = new URL(process.env.SF_BASE_URL).hostname;
  126 |   const state = JSON.parse(readFileSync(ADMIN_STORAGE_STATE, 'utf8')) as {
  127 |     cookies: { name: string; value: string; domain: string }[];
  128 |   };
  129 |   const sid = state.cookies.find((c) => c.name === 'sid' && c.domain.replace(/^\./, '') === host);
  130 |   return sid ? { instanceUrl: `https://${host}`, accessToken: sid.value } : null;
  131 | }
  132 | 
  133 | export function authFromCli(alias: string): Auth {
  134 |   // FORCE_COLOR is set for Playwright workers; without overriding it the CLI wraps its JSON in ANSI codes.
  135 |   const sf = <T>(cmd: string): T => JSON.parse(execSync(`sf ${cmd} -o ${alias} --json`, {
  136 |     encoding: 'utf8',
  137 |     stdio: ['ignore', 'pipe', 'ignore'],
  138 |     env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
  139 |   })).result as T;
  140 |   const { instanceUrl } = sf<{ instanceUrl: string }>('org display');
  141 |   const { accessToken } = sf<{ accessToken: string }>('org auth show-access-token');
  142 |   return { instanceUrl, accessToken };
  143 | }
  144 | 
```