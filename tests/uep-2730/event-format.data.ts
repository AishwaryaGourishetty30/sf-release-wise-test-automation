import { execSync } from 'node:child_process';
import { SalesforceApi, assertSfId, authFromCli, type Auth } from '../support/salesforce-api';

/** Every Event the suite creates starts with this, so leftovers are easy to find and purge. */
export const TEST_PREFIX = 'QA2730';

export const ACTIVE_FORMATS = ['In Person', 'Hybrid', 'Online'] as const;
export const RETIRED_FORMATS = ['On-Site', 'Off-Campus'] as const;
export type Format = (typeof ACTIVE_FORMATS)[number];

/** What the listing card shows for a stored format (UEP-188 toEventFormat()). */
export const CARD_LABEL: Record<Format | (typeof RETIRED_FORMATS)[number], string> = {
  'In Person': 'In Person',
  Hybrid: 'Hybrid',
  Online: 'Virtual',
  'On-Site': 'In Person',
  'Off-Campus': 'In Person',
};

export const APEX_TEST = { className: 'SummitEventsController_Coverage_TEST', method: 'testEventFormatOnTheListingCard' } as const;

/** How many days from today the per-test instances are placed (future, so they are listed as open). */
const DAYS_AHEAD = Number(process.env.UEP2730_EVENT_DAYS_AHEAD ?? 3);

export interface PicklistValue { value: string; active: boolean }

export interface CreatedInstance {
  eventId: string;
  instanceId: string;
  /** Title on the card: the instance title (single-level) or the event name (multi-level). */
  cardTitle: string;
  /** Instance date, YYYY-MM-DD. */
  date: string;
}

export interface StaleInstance {
  Id: string;
  Instance_Title__c: string;
  Location_Type_Override__c: string;
  Instance_Start_Date__c: string;
  Event__r: { Name: string };
}

export function sfApiConfigured(): boolean {
  return Boolean(process.env.SF_ORG_ALIAS || (process.env.SF_INSTANCE_URL && process.env.SF_ACCESS_TOKEN));
}

function resolveAuth(): Auth {
  const alias = process.env.SF_ORG_ALIAS;
  if (alias) return authFromCli(alias);
  return { instanceUrl: process.env.SF_INSTANCE_URL!, accessToken: process.env.SF_ACCESS_TOKEN! };
}

/** Local calendar date N days from today, YYYY-MM-DD (the list pages by the viewer's local month). */
function isoDateFromToday(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

/**
 * Seeds throwaway public Events for UEP-2730 and reads picklist metadata. Events (and their Instances) are deleted in
 * cleanup() unless KEEP_TEST_DATA=1.
 */
export class EventFormatData {
  private readonly created: string[] = [];

  private constructor(readonly sf: SalesforceApi) {}

  static async connect(): Promise<EventFormatData> {
    return new EventFormatData(await SalesforceApi.connect(resolveAuth()));
  }

  /** All values of a picklist, inactive ones included, in setup order (Tooling API CustomField metadata). */
  async picklistValues(object: 'Summit_Events' | 'Summit_Events_Instance', field: string): Promise<{ restricted: boolean; values: PicklistValue[] }> {
    const [obj] = await this.sf.query<{ Id: string }>(`SELECT Id FROM CustomObject WHERE DeveloperName = '${object}'`, true);
    const [fld] = await this.sf.query<{ Id: string }>(
      `SELECT Id FROM CustomField WHERE DeveloperName = '${field}' AND TableEnumOrId = '${assertSfId(obj.Id)}'`, true,
    );
    const [meta] = await this.sf.query<{ Metadata: { valueSet: { restricted: boolean; valueSetDefinition: { value: { valueName: string; isActive: boolean | null }[] } } } }>(
      `SELECT Metadata FROM CustomField WHERE Id = '${assertSfId(fld.Id)}'`, true,
    );
    const vs = meta.Metadata.valueSet;
    return { restricted: vs.restricted, values: vs.valueSetDefinition.value.map((v) => ({ value: v.valueName, active: v.isActive !== false })) };
  }

  /** Active picklist values as the REST describe returns them (what an API or Lightning user can pick). */
  async describeActiveValues(sobject: string, field: string): Promise<{ restricted: boolean; values: string[] }> {
    const { fields } = await this.sf.describe(sobject);
    const f = fields.find((x) => x.name === field);
    if (!f) throw new Error(`${field} not found on ${sobject}`);
    return { restricted: f.restrictedPicklist, values: f.picklistValues.filter((v) => v.active).map((v) => v.value) };
  }

  /** One public, Active event with the given format and one Active instance per entry in `instances`. */
  async createEvent(label: string, eventFormat: Format | null, instances: readonly { title: string; override: Format | null }[], multiLevel = false): Promise<CreatedInstance[]> {
    const date = isoDateFromToday(DAYS_AHEAD);
    const name = `${TEST_PREFIX} ${label} ${Date.now()}`.slice(0, 80);
    const eventId = await this.sf.create('Summit_Events__c', {
      Name: name,
      Event_Name__c: name,
      Event_Status__c: 'Active',
      Publication_Style__c: 'Public',
      Template__c: 'GeneralSLDS',
      Start_Date__c: date,
      End_Date__c: date,
      Location_Type__c: eventFormat,
      Multi_Level_Event__c: multiLevel,
    });
    this.created.push(eventId);
    const out: CreatedInstance[] = [];
    for (const inst of instances) {
      const title = `${name} ${inst.title}`.slice(0, 80);
      const instanceId = await this.sf.create('Summit_Events_Instance__c', {
        Event__c: eventId,
        Instance_Title__c: title,
        Active_Status__c: 'Active',
        Capacity__c: 50,
        Instance_Start_Date__c: date,
        Instance_End_Date__c: date,
        Instance_Start_Time__c: '09:00:00.000Z',
        Instance_End_Time__c: '17:00:00.000Z',
        Instance_Time_Zone__c: process.env.UEP1493_TIME_ZONE ?? 'Eastern Standard Time (America/Panama)',
        Location_Type_Override__c: inst.override,
      });
      out.push({ eventId, instanceId, cardTitle: multiLevel ? name : title, date });
    }
    return out;
  }

  async setOverride(instanceId: string, value: string | null): Promise<void> {
    await this.sf.update('Summit_Events_Instance__c', instanceId, { Location_Type_Override__c: value });
  }

  async override(instanceId: string): Promise<string | null> {
    const rec = await this.sf.get<{ Location_Type_Override__c: string | null }>('Summit_Events_Instance__c', instanceId, ['Location_Type_Override__c']);
    return rec.Location_Type_Override__c;
  }

  /** Instances (any date) whose override still holds a retired value. AC: 0 after the data update. */
  async instancesWithRetiredOverride(): Promise<StaleInstance[]> {
    return this.sf.query<StaleInstance>(
      'SELECT Id, Instance_Title__c, Location_Type_Override__c, Instance_Start_Date__c, Event__r.Name FROM Summit_Events_Instance__c '
      + `WHERE Location_Type_Override__c IN ('${RETIRED_FORMATS.join("','")}') ORDER BY Instance_Start_Date__c`,
    );
  }

  /**
   * Upcoming, publicly listed single-level instances with no override whose event still stores a retired value. The
   * event field is restricted, so such events cannot be created by the test; existing ones are read only.
   */
  async listedInstancesOnRetiredEventFormat(): Promise<{ Id: string; Instance_Title__c: string; Instance_Start_Date__c: string; Event__r: { Location_Type__c: string } }[]> {
    return this.sf.query(
      'SELECT Id, Instance_Title__c, Instance_Start_Date__c, Event__r.Location_Type__c FROM Summit_Events_Instance__c '
      + `WHERE Event__r.Location_Type__c IN ('${RETIRED_FORMATS.join("','")}') AND Location_Type_Override__c = null `
      + "AND Instance_Title__c != null AND Event__r.Multi_Level_Event__c = false "
      + "AND Event__r.Event_Status__c = 'Active' AND Active_Status__c = 'Active' AND Event__r.Publication_Style__c = 'Public' "
      + 'AND Event__r.Private_Event__c = false AND Private_Instance__c = false AND Instance_Start_Date__c > TODAY '
      + "AND (Event__r.Publish_Start_Date__c = null OR Event__r.Publish_Start_Date__c <= TODAY) "
      + "AND (Event__r.Publish_End_Date__c = null OR Event__r.Publish_End_Date__c >= TODAY) "
      + "AND Event__r.Audience__c EXCLUDES ('No Audience') ORDER BY Instance_Start_Date__c LIMIT 2",
    );
  }

  /** Source of the UEP-188 Apex test class, to check its override record uses an active value. */
  async apexTestBody(): Promise<string> {
    const [cls] = await this.sf.query<{ Body: string }>(`SELECT Body FROM ApexClass WHERE Name = '${APEX_TEST.className}'`);
    if (!cls) throw new Error(`${APEX_TEST.className} not found`);
    return cls.Body;
  }

  async cleanup(): Promise<void> {
    if (process.env.KEEP_TEST_DATA === '1') return;
    while (this.created.length) {
      await this.sf.delete('Summit_Events__c', assertSfId(this.created[0]));
      this.created.shift();
    }
  }

  async dispose(): Promise<void> {
    await this.sf.dispose();
  }
}

/** Runs one Apex test method in the org through the Salesforce CLI. Apex tests roll back their own data. */
export function runApexTest(): { outcome: string; message: string | null } {
  const alias = process.env.SF_ORG_ALIAS;
  if (!alias) throw new Error('SF_ORG_ALIAS is required to run the Apex test');
  let out: string;
  try {
    out = execSync(
      `sf apex run test --tests ${APEX_TEST.className}.${APEX_TEST.method} --synchronous --result-format json -o ${alias}`,
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' }, timeout: 300_000 },
    );
  } catch (e) {
    // The CLI exits non-zero when a test fails; its JSON result is still on stdout.
    out = (e as { stdout?: string }).stdout ?? '';
    if (!out) throw e;
  }
  const { result } = JSON.parse(out) as { result: { tests: { MethodName: string; Outcome: string; Message: string | null }[] } };
  const test = result.tests.find((t) => t.MethodName === APEX_TEST.method);
  if (!test) throw new Error(`${APEX_TEST.method} did not run`);
  return { outcome: test.Outcome, message: test.Message };
}
