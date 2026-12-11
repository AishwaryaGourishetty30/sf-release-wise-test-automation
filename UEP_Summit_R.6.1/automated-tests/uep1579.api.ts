import { SalesforceApi, assertSfId } from '../../tests/support/salesforce-api';
import { connectOrg } from '../../common/org-session';
import { ORG } from '../../common/orgs';

/**
 * Salesforce reads for UEP-1579 (Event Registration Number on the confirmation page) in the TEST_ORG org.
 * Registrations the suite creates are found by a UEP-1579-only email and deleted in cleanup().
 */
export interface Reg1579 {
  Id: string;
  Name: string;
  Status__c: string | null;
  Guest_Host__c: string | null;
  Event_Instance__c: string;
  Event_Instance__r: { Instance_Title__c: string | null } | null;
  Registrant_First_Name__c: string | null;
  Registrant_Last_Name__c: string | null;
}

const FIELDS = 'Id, Name, Status__c, Guest_Host__c, Event_Instance__c, Event_Instance__r.Instance_Title__c, '
  + 'Registrant_First_Name__c, Registrant_Last_Name__c';

const EMAIL = /^qa\.autotest\+uep1579\.[a-z0-9]+\.\d+@example\.com$/;

/** Every registrant this suite creates uses this shape, so cleanup can never touch other data. */
export function newEmail(tag: string): string {
  return `qa.autotest+uep1579.${tag}.${Date.now()}@example.com`;
}

function assertTestEmail(email: string): string {
  if (!EMAIL.test(email)) throw new Error(`Unexpected test email "${email}"`);
  return email;
}

export class Uep1579Api {
  private readonly emails: string[] = [];

  private constructor(readonly sf: SalesforceApi) {}

  static async connect(): Promise<Uep1579Api> {
    return new Uep1579Api(await connectOrg());
  }

  /** Registers an email for cleanup. Call before the email is typed into the site. */
  track(email: string): void {
    if (!this.emails.includes(email)) this.emails.push(assertTestEmail(email));
  }

  /** Main (non-guest) registrations for an email, in date order. */
  async hosts(email: string): Promise<Reg1579[]> {
    return this.sf.query<Reg1579>(
      `SELECT ${FIELDS} FROM Summit_Events_Registration__c WHERE Registrant_Email__c = '${assertTestEmail(email)}' `
      + 'AND Guest_Host__c = null ORDER BY Event_Instance__r.Instance_Start_Date__c, Name',
    );
  }

  async guests(hostIds: readonly string[]): Promise<Reg1579[]> {
    if (!hostIds.length) return [];
    return this.sf.query<Reg1579>(
      `SELECT ${FIELDS} FROM Summit_Events_Registration__c WHERE Guest_Host__c IN (${hostIds.map((id) => `'${assertSfId(id)}'`).join(',')}) `
      + 'ORDER BY Event_Instance__r.Instance_Start_Date__c, Name',
    );
  }

  /** Deletes every registration (guests first) of the tracked emails. */
  async cleanup(): Promise<void> {
    const emails = this.emails.splice(0);
    if (process.env.KEEP_TEST_DATA === '1') return;
    const failures: string[] = [];
    for (const email of emails) {
      try {
        const hosts = await this.hosts(email);
        const guests = await this.guests(hosts.map((h) => h.Id));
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
