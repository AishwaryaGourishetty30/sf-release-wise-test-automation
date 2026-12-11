import { assertSfId } from '../../tests/support/salesforce-api';
import { AdvancementApi, messageOf, type DescribeField, type FieldText, type SaveResult } from '../../UEP_Summit_R.6.0/automated-tests/advancement.api';
import { ORG } from '../../common/orgs';

/**
 * Salesforce API helper for the R.6.1 Visibility Control stories (UEP-1236, UEP-2894), as the automation user of the
 * TEST_ENV org. Login, org guard and throwaway events come from the R.6.0 AdvancementApi; this adds value-set,
 * field-permission and page reads, and throwaway Person Accounts, session types and ticket types.
 *
 * Everything this helper creates is deleted in cleanup() unless KEEP_TEST_DATA=1: Person Accounts named
 * "AutoTest R61 …" with a qa.autotest+r61… email, and session / ticket types under the throwaway "QAR6A …" events.
 */
export type { DescribeField, FieldText, SaveResult };
export { messageOf };

const clean = (s: string) => s.replace(/[^A-Za-z0-9_]/g, '');
const PERSON_EMAIL = /^qa\.autotest\+r61\.[a-z0-9]+\.\d+@example\.com$/;

/** Every Person Account the suites create uses this shape, so cleanup can never touch other data. */
export function newPersonEmail(tag: string): string {
  return `qa.autotest+r61.${tag}.${Date.now()}@example.com`;
}

export interface FieldGrant {
  field: string;
  holder: string;
  isProfile: boolean;
  userType: string | null;
  license: string | null;
  read: boolean;
  edit: boolean;
}

export interface PageField { field: string; behavior: string | null }

interface FlexiItem {
  componentInstance?: { componentName: string; componentInstanceProperties: { name: string; value: string | null }[] | null } | null;
  fieldInstance?: { fieldItem: string; fieldInstanceProperties: { name: string; value: string | null }[] | null } | null;
}
interface FlexiRegion { name: string; itemInstances: FlexiItem[] | null }

export class VisibilityApi {
  private readonly people: string[] = [];
  private readonly sessionTypes: string[] = [];

  private constructor(readonly adv: AdvancementApi) {}

  static async connect(): Promise<VisibilityApi> {
    return new VisibilityApi(await AdvancementApi.connect());
  }

  get sf() {
    return this.adv.sf;
  }

  // ------------------------------------------------------------------------------------------------
  // Metadata reads
  // ------------------------------------------------------------------------------------------------

  /** `Object.Field` names (of the given list) that the org does not have, for a "not deployed" skip. */
  async missingFields(fields: readonly { object: string; api: string }[]): Promise<string[]> {
    const missing: string[] = [];
    const byObject = new Map<string, Set<string>>();
    for (const { object } of fields) {
      if (byObject.has(object)) continue;
      const { fields: described } = await this.sf.describe(object);
      byObject.set(object, new Set(described.map((f) => f.name)));
    }
    for (const { object, api } of fields) if (!byObject.get(object)!.has(api)) missing.push(`${object}.${api}`);
    return missing;
  }

  async describeField(sobject: string, field: string): Promise<DescribeField> {
    return this.adv.describeField(sobject, field);
  }

  async fieldText(objectApiName: string, developerNames: readonly string[]): Promise<Map<string, FieldText>> {
    return this.adv.fieldText(objectApiName, developerNames);
  }

  async fieldMetadata(objectApiName: string, developerName: string): Promise<Record<string, unknown>> {
    return this.adv.fieldMetadata(objectApiName, developerName);
  }

  /** Label, description and values of a global value set (Tooling API). */
  async globalValueSet(developerName: string): Promise<{ label: string; description: string | null; values: { name: string; label: string; active: boolean }[] } | undefined> {
    const [row] = await this.sf.query<{ Id: string; MasterLabel: string; Description: string | null }>(
      `SELECT Id, MasterLabel, Description FROM GlobalValueSet WHERE DeveloperName = '${clean(developerName)}'`, true,
    );
    if (!row) return undefined;
    const [m] = await this.sf.query<{ Metadata: { customValue: { valueName?: string; fullName?: string; label: string; isActive: boolean | null }[] } }>(
      `SELECT Metadata FROM GlobalValueSet WHERE Id = '${assertSfId(row.Id)}'`, true,
    );
    return {
      label: row.MasterLabel,
      description: row.Description,
      values: m.Metadata.customValue.map((v) => ({ name: v.valueName ?? v.fullName ?? '', label: v.label, active: v.isActive !== false })),
    };
  }

  /** Every profile / permission set that grants read or edit on the fields (`Object.Field`). */
  async fieldGrants(fields: readonly string[]): Promise<FieldGrant[]> {
    const list = fields.map((f) => `'${f.replace(/[^A-Za-z0-9_.]/g, '')}'`).join(',');
    const rows = await this.sf.query<{
      Field: string; PermissionsRead: boolean; PermissionsEdit: boolean;
      Parent: { Name: string; IsOwnedByProfile: boolean; Profile: { Name: string; UserType: string } | null; License: { Name: string } | null };
    }>(
      'SELECT Field, PermissionsRead, PermissionsEdit, Parent.Name, Parent.IsOwnedByProfile, Parent.Profile.Name, '
      + `Parent.Profile.UserType, Parent.License.Name FROM FieldPermissions WHERE Field IN (${list})`,
    );
    return rows.filter((r) => r.PermissionsRead || r.PermissionsEdit).map((r) => ({
      field: r.Field,
      holder: r.Parent.IsOwnedByProfile ? `Profile: ${r.Parent.Profile?.Name}` : r.Parent.Name,
      isProfile: r.Parent.IsOwnedByProfile,
      userType: r.Parent.Profile?.UserType ?? null,
      license: r.Parent.License?.Name ?? null,
      read: r.PermissionsRead,
      edit: r.PermissionsEdit,
    }));
  }

  /**
   * Field sections of a Lightning record page (Dynamic Forms): section label → fields with their UI behavior
   * (readonly / required / none).
   */
  async recordPageSections(developerName: string): Promise<Map<string, PageField[]>> {
    const [p] = await this.sf.query<{ Id: string }>(`SELECT Id FROM FlexiPage WHERE DeveloperName = '${clean(developerName)}'`, true);
    if (!p) throw new Error(`Lightning record page ${developerName} not found`);
    const [m] = await this.sf.query<{ Metadata: { flexiPageRegions: FlexiRegion[] } }>(
      `SELECT Metadata FROM FlexiPage WHERE Id = '${assertSfId(p.Id)}'`, true,
    );
    const regions = new Map(m.Metadata.flexiPageRegions.map((r) => [r.name, r]));
    const sections = new Map<string, PageField[]>();

    const collect = (regionName: string, into: PageField[]): void => {
      for (const item of regions.get(regionName)?.itemInstances ?? []) {
        if (item.fieldInstance) {
          const prop = (n: string) => item.fieldInstance!.fieldInstanceProperties?.find((x) => x.name === n)?.value ?? null;
          into.push({ field: item.fieldInstance.fieldItem.replace(/^Record\./, ''), behavior: prop('uiBehavior') });
        }
        for (const prop of item.componentInstance?.componentInstanceProperties ?? []) {
          if (prop.value && regions.has(prop.value)) collect(prop.value, into);
        }
      }
    };

    for (const region of m.Metadata.flexiPageRegions) {
      for (const item of region.itemInstances ?? []) {
        const ci = item.componentInstance;
        if (ci?.componentName !== 'flexipage:fieldSection') continue;
        const label = ci.componentInstanceProperties?.find((x) => x.name === 'label')?.value ?? '';
        const fields: PageField[] = [];
        for (const prop of ci.componentInstanceProperties ?? []) if (prop.value && regions.has(prop.value)) collect(prop.value, fields);
        sections.set(label, [...(sections.get(label) ?? []), ...fields]);
      }
    }
    return sections;
  }

  /** Fields on a classic page layout of one object (layout names repeat across objects), with their behavior. */
  async layoutFields(objectApiName: string, layoutName: string): Promise<{ section: string; field: string; behavior: string | null }[]> {
    const [entity] = await this.sf.query<{ DurableId: string }>(
      `SELECT DurableId FROM EntityDefinition WHERE QualifiedApiName = '${clean(objectApiName)}'`, true,
    );
    if (!entity) throw new Error(`Object ${objectApiName} not found`);
    const [l] = await this.sf.query<{ Id: string }>(
      `SELECT Id FROM Layout WHERE TableEnumOrId = '${clean(entity.DurableId)}' AND Name = '${layoutName.replace(/[^A-Za-z0-9 _-]/g, '')}'`, true,
    );
    if (!l) throw new Error(`Layout "${layoutName}" not found on ${objectApiName}`);
    const [m] = await this.sf.query<{ Metadata: { layoutSections: { label: string; layoutColumns: { layoutItems: { field?: string; behavior?: string }[] | null }[] }[] } }>(
      `SELECT Metadata FROM Layout WHERE Id = '${assertSfId(l.Id)}'`, true,
    );
    return m.Metadata.layoutSections.flatMap((s) => s.layoutColumns.flatMap((c) => (c.layoutItems ?? [])
      .filter((i) => i.field).map((i) => ({ section: s.label, field: i.field!, behavior: i.behavior ?? null }))));
  }

  // ------------------------------------------------------------------------------------------------
  // Test data
  // ------------------------------------------------------------------------------------------------

  async createEvent(label: string, fields: Record<string, unknown> = {}): Promise<{ id: string; name: string; date: string }> {
    return this.adv.createEvent(label, fields);
  }

  async createInstance(eventId: string, title: string, date: string, fields: Record<string, unknown> = {}): Promise<string> {
    return this.adv.createInstance(eventId, title, date, fields);
  }

  async createSessionType(eventId: string, title: string, fields: Record<string, unknown> = {}): Promise<string> {
    const id = await this.sf.create('Summit_Events_Appointment_Type__c', { Summit_Events__c: eventId, Title__c: title, ...fields });
    this.sessionTypes.push(id);
    return id;
  }

  /** Ticket types under a throwaway event are deleted by the event cleanup. */
  async createTicketType(eventId: string, name: string, price: number, fields: Record<string, unknown> = {}): Promise<string> {
    return this.sf.create('Summit_Events_Ticket_Type__c', { Event__c: eventId, Name: name, Price__c: price, ...fields });
  }

  async createPerson(email: string, fields: Record<string, unknown>): Promise<string> {
    if (!PERSON_EMAIL.test(email)) throw new Error(`Unexpected test email "${email}"`);
    const [rt] = await this.sf.query<{ Id: string }>(
      "SELECT Id FROM RecordType WHERE SobjectType = 'Account' AND IsPersonType = true AND IsActive = true LIMIT 1",
    );
    if (!rt) throw new Error(`${ORG.label} has no active Person Account record type`);
    const id = await this.sf.create('Account', { RecordTypeId: rt.Id, PersonEmail: email, ...fields });
    this.people.push(id);
    return id;
  }

  /** Site registrations are found by email; tracked ones are deleted in cleanup (email shape checked by R.6.0). */
  trackRegistrant(email: string): void {
    this.adv.track(email);
  }

  async registrationByEmail(email: string): Promise<{ Id: string; Status__c: string } | undefined> {
    return this.adv.registrationByEmail(email);
  }

  async registrationDetail(id: string): Promise<{ Event_Instance__c: string; Registrant_First_Name__c: string; Registrant_Last_Name__c: string }> {
    return this.sf.get('Summit_Events_Registration__c', id, ['Event_Instance__c', 'Registrant_First_Name__c', 'Registrant_Last_Name__c']);
  }

  async appointmentTypesOf(registrationId: string): Promise<string[]> {
    const rows = await this.sf.query<{ Event_Appointment_Type__c: string }>(
      `SELECT Event_Appointment_Type__c FROM Summit_Events_Appointments__c WHERE Event_Registration__c = '${assertSfId(registrationId)}'`,
    );
    return rows.map((r) => r.Event_Appointment_Type__c);
  }

  async tryCreate(sobject: string, fields: Record<string, unknown>): Promise<SaveResult> {
    return this.adv.tryCreate(sobject, fields);
  }

  async tryUpdate(sobject: string, id: string, fields: Record<string, unknown>): Promise<SaveResult> {
    return this.adv.tryUpdate(sobject, id, fields);
  }

  async cleanup(): Promise<void> {
    const people = this.people.splice(0);
    const sessionTypes = this.sessionTypes.splice(0);
    if (process.env.KEEP_TEST_DATA === '1') return;
    const failures: string[] = [];
    const attempt = async (what: string, run: () => Promise<void>) => {
      try {
        await run();
      } catch (err) {
        failures.push(`${what}: ${messageOf(err)}`);
      }
    };
    for (const id of people) await attempt(`person account ${id}`, () => this.sf.delete('Account', id));
    for (const id of sessionTypes) await attempt(`session type ${id}`, () => this.sf.delete('Summit_Events_Appointment_Type__c', id));
    await attempt('throwaway events', () => this.adv.cleanup());
    if (failures.length) throw new Error(`Cleanup left ${failures.length} item(s) in ${ORG.label}:\n${failures.join('\n')}`);
  }

  async dispose(): Promise<void> {
    await this.adv.dispose();
  }
}
