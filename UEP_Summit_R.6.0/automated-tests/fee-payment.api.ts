import { SalesforceApi, assertSfId } from '../../tests/support/salesforce-api';
import { connectOrg } from './org';
import { ORG, UEP2396 } from './test-data';

/**
 * Salesforce reads for UEP-2396 / UEP-2807 / UEP-2808 in the TEST_ORG org (field names verified in UEPTest 2026-11-16).
 *
 * Summit_Events_Fee__c.Summit_Events_Payment__c is the lookup the story populates;
 * Summit_Events_Payment__c.Event_Registration__c is the master-detail to the registration.
 */
export interface Fee {
  Id: string;
  Event_Registration__c: string;
  Event_Fee__c: number | null;
  Event_Fee_Type__c: string | null;
  Description__c: string | null;
  Event_Fee_Allocation__c: string | null;
  Summit_Events_Payment__c: string | null;
  LastModifiedDate: string;
}

export interface Payment {
  Id: string;
  Name: string;
  Event_Registration__c: string;
  Payment_Amount__c: number | null;
  Payment_Status__c: string | null;
  zBU_Fee_Amount__c: number | null;
  zBU_Donation_Amount__c: number | null;
  Transaction_ID__c: string | null;
  CreatedDate: string;
}

export interface Registration {
  Id: string;
  Name: string;
  Status__c: string | null;
  Guest_Host__c: string | null;
  Event_Instance__c: string;
  Registrant_First_Name__c: string | null;
}

const FEE_FIELDS = 'Id, Event_Registration__c, Event_Fee__c, Event_Fee_Type__c, Description__c, '
  + 'Event_Fee_Allocation__c, Summit_Events_Payment__c, LastModifiedDate';
const PAY_FIELDS = 'Id, Name, Event_Registration__c, Payment_Amount__c, Payment_Status__c, zBU_Fee_Amount__c, '
  + 'zBU_Donation_Amount__c, Transaction_ID__c, CreatedDate';
const REG_FIELDS = 'Id, Name, Status__c, Guest_Host__c, Event_Instance__c, Registrant_First_Name__c';

export const DONATION = UEP2396.donationFeeType;

const EMAIL = /^qa\.autotest\+uep2396\.[a-z0-9]+\.\d+@example\.com$/;

/** Every registrant this suite creates uses this shape, so cleanup can never touch other data. */
export function newEmail(tag: string): string {
  return `qa.autotest+uep2396.${tag}.${Date.now()}@example.com`;
}

function assertTestEmail(email: string): string {
  if (!EMAIL.test(email)) throw new Error(`Unexpected test email "${email}"`);
  return email;
}

const idList = (ids: readonly string[]) => ids.map((id) => `'${assertSfId(id)}'`).join(',');

const sum = (fees: readonly Fee[]) => fees.reduce((s, f) => s + (f.Event_Fee__c ?? 0), 0);

/** Totals of the fees linked to one payment, split the way the payment's amount fields are. */
export function linkedTotals(fees: readonly Fee[]): { all: number; donation: number; other: number } {
  const donation = fees.filter((f) => f.Event_Fee_Type__c === DONATION);
  const other = fees.filter((f) => f.Event_Fee_Type__c !== DONATION);
  return { all: sum(fees), donation: sum(donation), other: sum(other) };
}

export class FeePaymentApi {
  private readonly emails: string[] = [];

  private constructor(readonly sf: SalesforceApi) {}

  /** The TEST_ORG org, as its Salesforce CLI user (checked against the profile in test-data.ts). */
  static async connect(): Promise<FeePaymentApi> {
    return new FeePaymentApi(await connectOrg());
  }

  /** Registers an email for cleanup. Call as soon as the email is typed into the site. */
  track(email: string): void {
    if (!this.emails.includes(email)) this.emails.push(assertTestEmail(email));
  }

  /** Main (non-guest) registrations for an email, oldest first. */
  async hostRegistrations(email: string): Promise<Registration[]> {
    return this.sf.query<Registration>(
      `SELECT ${REG_FIELDS} FROM Summit_Events_Registration__c WHERE Registrant_Email__c = '${assertTestEmail(email)}' `
      + 'AND Guest_Host__c = null ORDER BY Event_Instance__r.Instance_Start_Date__c, CreatedDate',
    );
  }

  async guestRegistrations(hostIds: readonly string[]): Promise<Registration[]> {
    if (!hostIds.length) return [];
    return this.sf.query<Registration>(
      `SELECT ${REG_FIELDS} FROM Summit_Events_Registration__c WHERE Guest_Host__c IN (${idList(hostIds)}) ORDER BY Name`,
    );
  }

  async registration(id: string): Promise<Registration> {
    const [reg] = await this.sf.query<Registration>(`SELECT ${REG_FIELDS} FROM Summit_Events_Registration__c WHERE Id = '${assertSfId(id)}'`);
    return reg;
  }

  async fees(registrationIds: readonly string[]): Promise<Fee[]> {
    if (!registrationIds.length) return [];
    return this.sf.query<Fee>(
      `SELECT ${FEE_FIELDS} FROM Summit_Events_Fee__c WHERE Event_Registration__c IN (${idList(registrationIds)}) ORDER BY Id`,
    );
  }

  async feesLinkedTo(paymentId: string): Promise<Fee[]> {
    return this.sf.query<Fee>(
      `SELECT ${FEE_FIELDS} FROM Summit_Events_Fee__c WHERE Summit_Events_Payment__c = '${assertSfId(paymentId)}' ORDER BY Id`,
    );
  }

  async payments(registrationIds: readonly string[]): Promise<Payment[]> {
    if (!registrationIds.length) return [];
    return this.sf.query<Payment>(
      `SELECT ${PAY_FIELDS} FROM Summit_Events_Payment__c WHERE Event_Registration__c IN (${idList(registrationIds)}) ORDER BY CreatedDate`,
    );
  }

  async payment(id: string): Promise<Payment> {
    const [p] = await this.sf.query<Payment>(`SELECT ${PAY_FIELDS} FROM Summit_Events_Payment__c WHERE Id = '${assertSfId(id)}'`);
    return p;
  }

  /** Deletes every registration of the tracked emails (payments and fees are master-detail children). */
  async cleanup(): Promise<void> {
    const emails = this.emails.splice(0);
    if (process.env.KEEP_TEST_DATA === '1') return;
    // Every email gets its own attempt: one failed delete must not leave the rest behind.
    const failures: string[] = [];
    for (const email of emails) {
      try {
        const hosts = await this.hostRegistrations(email);
        const guests = await this.guestRegistrations(hosts.map((h) => h.Id));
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
