import { SalesforceApi, assertSfId } from '../../tests/support/salesforce-api';
import { connectOrg, fixture, messageOf } from './org';
import { ORG, PREFIX, THROWAWAY_EVENT } from './test-data';

/**
 * Salesforce API helper for the R.6.0 Advancement stories (UEP-2853, UEP-218, UEP-2820, UEP-2821, UEP-2840, UEP-2869),
 * as the CLI user of the TEST_ORG org (see test-data.ts). Field and object names verified in UEPTest 2026-11-17.
 *
 * Events are cloned from a working Engage event (fixtures.basicTemplateEventId / ticketedTemplateEventId) so the public
 * site can show and register them. Every event this helper creates is named "QAR6A …" and is deleted (with its
 * instances, ticket types and registrations) in cleanup() unless KEEP_TEST_DATA=1. Nothing else in the org is changed.
 */
export { PREFIX, messageOf };

export const TIME_ZONE = ORG.timeZone;
export const DAYS_AHEAD = THROWAWAY_EVENT.daysAhead;

export interface SaveResult {
  id?: string;
  error?: string;
}

export interface FieldText {
  DeveloperName: string;
  InlineHelpText: string | null;
  Description: string | null;
}

export interface LayoutItem { field?: string; behavior?: string }
export interface LayoutSection {
  label: string;
  style: string;
  layoutColumns: { layoutItems: LayoutItem[] | null }[];
}

export interface Instance {
  Id: string;
  Event__c: string;
  Instance_Title__c: string;
  Active_Status__c: string;
  Instance_Start_Date__c: string;
  Instance_Details_Page_Link__c: string | null;
}

/** Local calendar date N days from today, YYYY-MM-DD. */
export function isoDateFromToday(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

const EMAIL = /^qa\.autotest\+r6a\.[a-z0-9]+\.\d+@example\.com$/;

/** Every registrant the suites create uses this shape, so cleanup can never touch other data. */
export function newEmail(tag: string): string {
  return `qa.autotest+r6a.${tag}.${Date.now()}@example.com`;
}

export class AdvancementApi {
  private readonly events: string[] = [];
  private readonly emails: string[] = [];
  private templates = new Map<string, Record<string, unknown>>();

  private constructor(readonly sf: SalesforceApi) {}

  static async connect(): Promise<AdvancementApi> {
    return new AdvancementApi(await connectOrg());
  }

  // ------------------------------------------------------------------------------------------------
  // Metadata reads
  // ------------------------------------------------------------------------------------------------

  /** Help text and description of custom fields (DeveloperName without __c). */
  async fieldText(objectApiName: string, developerNames: readonly string[]): Promise<Map<string, FieldText>> {
    const names = developerNames.map((n) => `'${n.replace(/[^A-Za-z0-9_]/g, '')}'`).join(',');
    const rows = await this.sf.query<FieldText>(
      'SELECT DeveloperName, InlineHelpText, Description FROM CustomField '
      + `WHERE EntityDefinition.QualifiedApiName = '${objectApiName.replace(/[^A-Za-z0-9_]/g, '')}' AND DeveloperName IN (${names})`,
      true,
    );
    return new Map(rows.map((r) => [r.DeveloperName, r]));
  }

  /** Full field metadata (one Tooling row per query is a platform limit for the Metadata column). */
  async fieldMetadata(objectApiName: string, developerName: string): Promise<Record<string, unknown>> {
    const [f] = await this.sf.query<{ Id: string }>(
      'SELECT Id FROM CustomField '
      + `WHERE EntityDefinition.QualifiedApiName = '${objectApiName.replace(/[^A-Za-z0-9_]/g, '')}' `
      + `AND DeveloperName = '${developerName.replace(/[^A-Za-z0-9_]/g, '')}'`,
      true,
    );
    if (!f) throw new Error(`${objectApiName}.${developerName} not found`);
    const [m] = await this.sf.query<{ Metadata: Record<string, unknown> }>(
      `SELECT Metadata FROM CustomField WHERE Id = '${assertSfId(f.Id)}'`, true,
    );
    return m.Metadata;
  }

  async describeField(sobject: string, field: string): Promise<DescribeField> {
    const { fields } = await this.sf.describe(sobject) as unknown as { fields: DescribeField[] };
    const f = fields.find((x) => x.name === field);
    if (!f) throw new Error(`${field} not found on ${sobject}`);
    return f;
  }

  async layoutSections(layoutName: string): Promise<LayoutSection[]> {
    const [l] = await this.sf.query<{ Id: string }>(
      `SELECT Id FROM Layout WHERE Name = '${layoutName.replace(/[^A-Za-z0-9 _-]/g, '')}'`, true,
    );
    if (!l) throw new Error(`Layout "${layoutName}" not found`);
    const [m] = await this.sf.query<{ Metadata: { layoutSections: LayoutSection[] } }>(
      `SELECT Metadata FROM Layout WHERE Id = '${assertSfId(l.Id)}'`, true,
    );
    return m.Metadata.layoutSections;
  }

  async validationRule(objectApiName: string, name: string): Promise<{ Active: boolean; Description: string | null; ErrorMessage: string } | undefined> {
    const [vr] = await this.sf.query<{ Active: boolean; Description: string | null; ErrorMessage: string }>(
      'SELECT Active, Description, ErrorMessage FROM ValidationRule '
      + `WHERE EntityDefinition.QualifiedApiName = '${objectApiName.replace(/[^A-Za-z0-9_]/g, '')}' `
      + `AND ValidationName = '${name.replace(/[^A-Za-z0-9_]/g, '')}'`,
      true,
    );
    return vr;
  }

  async siteBaseUrl(): Promise<{ base: string | null; path: string | null }> {
    const [s] = await this.sf.query<{ Experience_Site_Base_URL__c: string | null; Experience_Events_Path__c: string | null }>(
      'SELECT Experience_Site_Base_URL__c, Experience_Events_Path__c FROM Summit_Events_Settings__c LIMIT 1',
    );
    return { base: s?.Experience_Site_Base_URL__c ?? null, path: s?.Experience_Events_Path__c ?? null };
  }

  /** Detail columns of a report (Analytics REST API describe). */
  async reportColumns(developerName: string): Promise<string[]> {
    const [r] = await this.sf.query<{ Id: string }>(
      `SELECT Id FROM Report WHERE DeveloperName = '${developerName.replace(/[^A-Za-z0-9_]/g, '')}'`,
    );
    if (!r) throw new Error(`Report ${developerName} not found`);
    const d = await this.sf.getRaw(`analytics/reports/${assertSfId(r.Id)}/describe`) as {
      reportMetadata: { detailColumns: string[] };
    };
    return d.reportMetadata.detailColumns;
  }

  // ------------------------------------------------------------------------------------------------
  // Test data
  // ------------------------------------------------------------------------------------------------

  private async template(id: string): Promise<Record<string, unknown>> {
    const cached = this.templates.get(id);
    if (cached) return { ...cached };
    const createable = new Set(((await this.sf.describe('Summit_Events__c')) as unknown as { fields: { name: string; createable: boolean }[] })
      .fields.filter((f) => f.createable).map((f) => f.name));
    const raw = await this.sf.get<Record<string, unknown>>('Summit_Events__c', id, [...createable]);
    const event = Object.fromEntries(Object.entries(raw).filter(([k, v]) => createable.has(k) && v !== null && k !== 'OwnerId'));
    for (const k of Object.keys(event)) {
      if (/^Ask_/.test(k) && k !== 'Ask_If_Parent__c' && k !== 'Ask_Third_Party_Registrant__c') event[k] = 'Do not ask';
      if (/^Add_Info_Question_/.test(k)) event[k] = null;
      if (/^(Event_Fee|Donation_Allocation|Multi_Level)/.test(k)) event[k] = null;
    }
    this.templates.set(id, event);
    return { ...event };
  }

  /**
   * A public single-level event cloned from the org's basic template event, dated DAYS_AHEAD from today.
   * `ticketed` clones the ticketed template instead (ticketing on, Stripe gateway), with guests and the donation step off.
   */
  async createEvent(label: string, fields: Record<string, unknown> = {}, opts: { ticketed?: boolean } = {}): Promise<{ id: string; name: string; date: string }> {
    const date = isoDateFromToday(DAYS_AHEAD);
    const name = `${PREFIX} ${label} ${Date.now()}`.slice(0, 80);
    const event = await this.template(fixture(opts.ticketed ? 'ticketedTemplateEventId' : 'basicTemplateEventId'));
    Object.assign(event, {
      Name: name,
      Event_Name__c: name,
      Event_description__c: `<p>${PREFIX} QA event (R.6.0 automated tests). Deleted after the run.</p>`,
      Event_Short_Listing_Description__c: `<p>${PREFIX} QA event.</p>`,
      Event_Footer__c: null,
      Event_Status__c: 'Active',
      Publication_Style__c: 'Public',
      Private_Event__c: false,
      Publish_Start_Date__c: null,
      Publish_End_Date__c: null,
      Start_Date__c: date,
      End_Date__c: date,
      Multi_Level_Event__c: false,
      Multi_Level_Registration_URL__c: null,
      Alternate_Registration_URL__c: null,
      Ticketing_Enabled__c: Boolean(opts.ticketed),
      Display_Guest_Registration__c: false,
      Display_Optional_Donation__c: false,
      Event_Fee__c: null,
      Registration_Email_Restriction__c: THROWAWAY_EVENT.emailRestriction,
      Filter_Category__c: THROWAWAY_EVENT.filterCategory,
      zBU_Responsible_Department__c: THROWAWAY_EVENT.responsibleDepartment,
      zBU_Include_In_Email_Content__c: false,
      ...fields,
    });
    if (!opts.ticketed) event.Payment_Gateway__c = null;
    const id = await this.sf.create('Summit_Events__c', event);
    this.events.push(id);
    return { id, name, date };
  }

  async createInstance(eventId: string, title: string, date: string, fields: Record<string, unknown> = {}): Promise<string> {
    return this.sf.create('Summit_Events_Instance__c', {
      Event__c: eventId,
      Instance_Title__c: title.slice(0, 80),
      Active_Status__c: 'Active',
      Instance_Start_Date__c: date,
      Instance_End_Date__c: date,
      // The site shows the stored time as-is, so times are written with a Z suffix.
      Instance_Start_Time__c: THROWAWAY_EVENT.instanceStartTime,
      Instance_End_Time__c: THROWAWAY_EVENT.instanceEndTime,
      Instance_Time_Zone__c: TIME_ZONE,
      Capacity__c: THROWAWAY_EVENT.capacity,
      Location_Title_Override__c: THROWAWAY_EVENT.location,
      ...fields,
    });
  }

  async instance(id: string): Promise<Instance> {
    return this.sf.get<Instance>('Summit_Events_Instance__c', id,
      ['Id', 'Event__c', 'Instance_Title__c', 'Active_Status__c', 'Instance_Start_Date__c', 'Instance_Details_Page_Link__c']);
  }

  async instanceIdsOf(eventId: string): Promise<string[]> {
    const rows = await this.sf.query<{ Id: string }>(
      `SELECT Id FROM Summit_Events_Instance__c WHERE Event__c = '${assertSfId(eventId)}'`,
    );
    return rows.map((r) => r.Id);
  }

  async tryCreate(sobject: string, fields: Record<string, unknown>): Promise<SaveResult> {
    try {
      return { id: await this.sf.create(sobject, fields) };
    } catch (err) {
      return { error: messageOf(err) };
    }
  }

  async tryUpdate(sobject: string, id: string, fields: Record<string, unknown>): Promise<SaveResult> {
    try {
      await this.sf.update(sobject, id, fields);
      return { id };
    } catch (err) {
      return { error: messageOf(err) };
    }
  }

  /** Registrations created through the site are tracked by email so cleanup removes them. */
  track(email: string): void {
    if (!EMAIL.test(email)) throw new Error(`Unexpected test email "${email}"`);
    if (!this.emails.includes(email)) this.emails.push(email);
  }

  async registrationByEmail(email: string): Promise<{ Id: string; Status__c: string } | undefined> {
    if (!EMAIL.test(email)) throw new Error(`Unexpected test email "${email}"`);
    const [r] = await this.sf.query<{ Id: string; Status__c: string }>(
      `SELECT Id, Status__c FROM Summit_Events_Registration__c WHERE Registrant_Email__c = '${email}' ORDER BY CreatedDate DESC LIMIT 1`,
    );
    return r;
  }

  async ticketLines(registrationId: string): Promise<{ Id: string; Ticket_Type__c: string; Quantity__c: number; Unit_Price__c: number | null }[]> {
    return this.sf.query(
      'SELECT Id, Ticket_Type__c, Quantity__c, Unit_Price__c FROM Summit_Events_Registration_Ticket__c '
      + `WHERE Event_Registration__c = '${assertSfId(registrationId)}'`,
    );
  }

  async cleanup(): Promise<void> {
    const events = this.events.splice(0);
    const emails = this.emails.splice(0);
    if (process.env.KEEP_TEST_DATA === '1') return;
    // Every record gets its own attempt: one failed delete must not leave the rest of the test data behind.
    const failures: string[] = [];
    const attempt = async (what: string, run: () => Promise<void>) => {
      try {
        await run();
      } catch (err) {
        failures.push(`${what}: ${err instanceof Error ? err.message : String(err)}`);
      }
    };
    for (const email of emails) {
      await attempt(`registrations of ${email}`, async () => {
        const regs = await this.sf.query<{ Id: string }>(
          `SELECT Id FROM Summit_Events_Registration__c WHERE Registrant_Email__c = '${email}'`,
        );
        for (const r of regs) {
          for (const line of await this.ticketLines(r.Id)) await this.sf.delete('Summit_Events_Registration_Ticket__c', line.Id);
          await this.sf.delete('Summit_Events_Registration__c', r.Id);
        }
      });
    }
    for (const id of events.reverse()) {
      await attempt(`event ${id}`, async () => {
        // Ticket types look up the event; remove them first so the event delete is not blocked.
        const types = await this.sf.query<{ Id: string }>(
          `SELECT Id FROM Summit_Events_Ticket_Type__c WHERE Event__c = '${assertSfId(id)}'`,
        );
        for (const t of types) await this.sf.delete('Summit_Events_Ticket_Type__c', t.Id);
        await this.sf.delete('Summit_Events__c', id);
      });
    }
    if (failures.length) throw new Error(`Cleanup left ${failures.length} item(s) in ${ORG.label}:\n${failures.join('\n')}`);
  }

  async dispose(): Promise<void> {
    await this.sf.dispose();
  }
}

export interface DescribeField {
  name: string;
  label: string;
  type: string;
  length: number;
  calculated: boolean;
  calculatedFormula: string | null;
  nillable: boolean;
  updateable: boolean;
  filterable: boolean;
  sortable: boolean;
  inlineHelpText: string | null;
  restrictedPicklist: boolean;
  controllerName: string | null;
  picklistValues: { value: string; label: string; active: boolean; validFor: string | null }[];
}

/** Values of a dependent picklist that are valid for the controlling value at `controllerIndex` (describe validFor bitmap). */
export function dependentValues(field: DescribeField, controllerIndex: number): string[] {
  return field.picklistValues.filter((v) => {
    if (!v.validFor) return false;
    const bytes = Buffer.from(v.validFor, 'base64');
    return ((bytes[controllerIndex >> 3] ?? 0) & (0x80 >> (controllerIndex % 8))) !== 0;
  }).map((v) => v.value);
}
