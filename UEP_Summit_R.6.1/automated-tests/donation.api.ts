import { SalesforceApi, assertSfId } from '../../tests/support/salesforce-api';
import { connectOrg } from '../../common/org-session';
import { ORG } from '../../common/orgs';
import { UEP2115 } from './test-data';

/**
 * Salesforce reads for UEP-2115 in the TEST_ORG org: donation fee lines, their registration and payment, and the two
 * Advancement Events reports (BBEC Export 4, Donation Missing Event Name). Same login and org guard as R.6.0.
 *
 * Reports are run through the Analytics REST API. A run with changed filters (POST analytics/reports/<id>) is a
 * one-off: nothing is saved to the report.
 */

export interface DonationFee {
  Id: string;
  Name: string;
  Event_Registration__c: string;
  Event_Fee__c: number | null;
  Event_Fee_Type__c: string | null;
  Event_Fee_Allocation__c: string | null;
  Event_Fee_Allocation__r: { Name: string } | null;
  Summit_Events__c: string | null;
  Summit_Events_Payment__c: string | null;
}

export interface Registration {
  Id: string;
  Name: string;
  Status__c: string | null;
  Event__c: string;
  Registrant_First_Name__c: string | null;
  Registrant_Last_Name__c: string | null;
}

export interface ReportFilter {
  column: string;
  filterType?: string;
  isRunPageEditable?: boolean;
  operator: string;
  value: string;
}

export interface ReportMetadata {
  id: string;
  name: string;
  reportBooleanFilter: string | null;
  reportFilters: ReportFilter[];
  detailColumns: string[];
  [key: string]: unknown;
}

/** One report row as column API name → { label, value }. */
export type ReportRow = Record<string, { label: string; value: unknown }>;

export interface ReportRun {
  rows: ReportRow[];
  /** False when the report hit the 2,000-row limit of a synchronous run. */
  allData: boolean;
}

const FEE_FIELDS = 'Id, Name, Event_Registration__c, Event_Fee__c, Event_Fee_Type__c, Event_Fee_Allocation__c, '
  + 'Event_Fee_Allocation__r.Name, Summit_Events__c, Summit_Events_Payment__c';
const REG_FIELDS = 'Id, Name, Status__c, Event__c, Registrant_First_Name__c, Registrant_Last_Name__c';

const EMAIL = /^qa\.autotest\+uep2115\.[a-z0-9]+\.\d+@example\.com$/;

/** Every registrant this suite creates uses this shape, so cleanup can never touch other data. */
export function newEmail(tag: string): string {
  return `qa.autotest+uep2115.${tag}.${Date.now()}@example.com`;
}

function assertTestEmail(email: string): string {
  if (!EMAIL.test(email)) throw new Error(`Unexpected test email "${email}"`);
  return email;
}

/** A blank report cell shows as "-" (or empty). */
export const isBlank = (label: string | undefined | null): boolean => !label || label.trim() === '' || label.trim() === '-';

export class DonationApi {
  private readonly emails: string[] = [];

  private constructor(readonly sf: SalesforceApi) {}

  static async connect(): Promise<DonationApi> {
    return new DonationApi(await connectOrg());
  }

  /** Registers an email for cleanup. Call before the email is typed into the site. */
  track(email: string): void {
    if (!this.emails.includes(email)) this.emails.push(assertTestEmail(email));
  }

  // ---- metadata -------------------------------------------------------------------------------------------------

  async hasField(sobject: string, field: string): Promise<boolean> {
    const d = await this.sf.describe(sobject);
    return d.fields.some((f) => f.name === field);
  }

  /** Report Id by developer name, or undefined when the org does not have it. */
  async reportId(developerName: string): Promise<string | undefined> {
    if (!/^\w+$/.test(developerName)) throw new Error(`Bad report developer name "${developerName}"`);
    const [r] = await this.sf.query<{ Id: string }>(`SELECT Id FROM Report WHERE DeveloperName = '${developerName}'`);
    return r?.Id;
  }

  async reportFolder(id: string): Promise<string | null> {
    const [r] = await this.sf.query<{ FolderName: string | null }>(`SELECT FolderName FROM Report WHERE Id = '${assertSfId(id)}'`);
    return r?.FolderName ?? null;
  }

  async reportMetadata(id: string): Promise<ReportMetadata> {
    const res = await this.sf.getRaw(`analytics/reports/${assertSfId(id)}/describe`) as { reportMetadata: ReportMetadata };
    return res.reportMetadata;
  }

  /** Runs the report as saved, or with the given metadata (run-time filters, not saved). */
  async runReport(id: string, metadata?: ReportMetadata): Promise<ReportRun> {
    const path = `analytics/reports/${assertSfId(id)}?includeDetails=true`;
    const res = (metadata ? await this.sf.postRaw(path, { reportMetadata: metadata }) : await this.sf.getRaw(path)) as {
      allData: boolean;
      reportMetadata: { detailColumns: string[] };
      factMap: Record<string, { rows?: { dataCells: { label: string; value: unknown }[] }[] }>;
    };
    const columns = res.reportMetadata.detailColumns;
    const rows = (res.factMap['T!T']?.rows ?? []).map((r) =>
      Object.fromEntries(columns.map((c, i) => [c, r.dataCells[i]])) as ReportRow);
    return { rows, allData: res.allData };
  }

  // ---- data -----------------------------------------------------------------------------------------------------

  async registrationsFor(email: string): Promise<Registration[]> {
    return this.sf.query<Registration>(
      `SELECT ${REG_FIELDS} FROM Summit_Events_Registration__c WHERE Registrant_Email__c = '${assertTestEmail(email)}' `
      + 'AND Guest_Host__c = null ORDER BY CreatedDate',
    );
  }

  async registration(id: string): Promise<Registration> {
    const [r] = await this.sf.query<Registration>(`SELECT ${REG_FIELDS} FROM Summit_Events_Registration__c WHERE Id = '${assertSfId(id)}'`);
    return r;
  }

  async fees(registrationId: string): Promise<DonationFee[]> {
    return this.sf.query<DonationFee>(
      `SELECT ${FEE_FIELDS} FROM Summit_Events_Fee__c WHERE Event_Registration__c = '${assertSfId(registrationId)}' ORDER BY CreatedDate, Id`,
    );
  }

  async donations(registrationId: string): Promise<DonationFee[]> {
    return (await this.fees(registrationId)).filter((f) => f.Event_Fee_Type__c === UEP2115.donationFeeType);
  }

  async payments(registrationId: string): Promise<{ Id: string; Name: string; Payment_Status__c: string | null; Transaction_ID__c: string | null }[]> {
    return this.sf.query(
      'SELECT Id, Name, Payment_Status__c, Transaction_ID__c FROM Summit_Events_Payment__c '
      + `WHERE Event_Registration__c = '${assertSfId(registrationId)}' ORDER BY CreatedDate`,
    );
  }

  /** Deletes every registration of the tracked emails (fees and payments are master-detail children). */
  async cleanup(): Promise<void> {
    const emails = this.emails.splice(0);
    if (process.env.KEEP_TEST_DATA === '1') return;
    const failures: string[] = [];
    for (const email of emails) {
      try {
        const hosts = await this.registrationsFor(email);
        const guests = hosts.length
          ? await this.sf.query<{ Id: string }>(
            `SELECT Id FROM Summit_Events_Registration__c WHERE Guest_Host__c IN (${hosts.map((h) => `'${assertSfId(h.Id)}'`).join(',')})`)
          : [];
        for (const r of [...guests, ...hosts]) await this.sf.delete('Summit_Events_Registration__c', r.Id);
      } catch (err) {
        failures.push(`registrations of ${email}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    if (failures.length) throw new Error(`Cleanup left ${failures.length} item(s) in ${ORG.label}:\n${failures.join('\n')}`);
  }

  async dispose(): Promise<void> {
    await this.sf.dispose();
  }
}

// ---- Export 4 run-time variants ---------------------------------------------------------------------------------

const E4 = UEP2115.export4;

/**
 * Export 4 as saved, with the three "modified YESTERDAY" filters widened to the last 10 years so a gift made today
 * (or any day) shows. Filters 1 (Optional Donation) and 5 (status not Started) and the boolean logic stay as saved.
 */
export function export4AllDates(saved: ReportMetadata): ReportMetadata {
  return {
    ...saved,
    reportFilters: saved.reportFilters.map((f, i) =>
      ((E4.dateFilterIndexes as readonly number[]).includes(i) ? { ...f, operator: 'greaterOrEqual', value: 'LAST_N_DAYS:3650' } : f)),
  };
}

/** export4AllDates narrowed to one registration (an extra filter ANDed onto the saved logic). */
export function export4ForRegistration(saved: ReportMetadata, registrationId: string): ReportMetadata {
  const wide = export4AllDates(saved);
  const filters = [...wide.reportFilters, { column: E4.registrationIdColumn, filterType: 'fieldValue', operator: 'equals', value: assertSfId(registrationId) }];
  const logic = wide.reportBooleanFilter
    ? `(${wide.reportBooleanFilter}) AND ${filters.length}`
    : filters.map((_, i) => i + 1).join(' AND ');
  return { ...wide, reportFilters: filters, reportBooleanFilter: logic };
}

/**
 * Control run: the same as export4ForRegistration but with the status filter (5) made a no-op (it repeats filter 1),
 * so a test can show a gift is left out because of its registration status and nothing else.
 */
export function withoutStatusFilter(meta: ReportMetadata): ReportMetadata {
  return {
    ...meta,
    reportFilters: meta.reportFilters.map((f) =>
      (f.column === E4.statusFilter.column ? { ...f, column: E4.typeFilter.column, operator: E4.typeFilter.operator, value: E4.typeFilter.value } : f)),
  };
}
