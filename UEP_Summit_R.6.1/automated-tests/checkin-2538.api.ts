import { SalesforceApi, assertSfId } from '../../tests/support/salesforce-api';
import { connectOrg } from '../../common/org-session';
import { ORG } from '../../common/orgs';
import { UEP2538, type RegStatus } from './test-data-2538';

/**
 * UEP-2538 test data: throwaway registrations (one per status) on the Winter Alumni Receptions "Networking Evening"
 * date, with a session on some, all under one last-name token per run so search finds only them. Deleted in cleanup.
 */

export interface CheckInState {
  Id: string;
  Name: string;
  Status__c: string | null;
  Check_In_DateTime__c: string | null;
  Checked_In_By__c: string | null;
}

export interface TestReg {
  id: string;
  status: RegStatus;
  first: string;
  last: string;
  /** "First Last" as the page shows it. */
  name: string;
  email: string;
  sessionId?: string;
}

const EMAIL = /^qa\.autotest\+uep2538\.[a-z0-9]+\.\d+@example\.com$/;
const TOKEN = /^QA2538r[a-z0-9]+$/;

/** The Winter event and its test date in the run's org. */
export interface Target2538 {
  eventId: string;
  instanceId: string;
}

/** A value quoted for a SOQL string literal. */
const soql = (v: string): string => v.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

export class CheckIn2538Api {
  private readonly ids: string[] = [];
  private target?: Target2538;

  /** Last-name token shared by this run's registrations (search term). */
  readonly token = `QA2538r${Date.now().toString(36)}`;

  private constructor(readonly sf: SalesforceApi) {}

  static async connect(): Promise<CheckIn2538Api> {
    return new CheckIn2538Api(await connectOrg());
  }

  /**
   * Finds the Winter event and its test date by name in the run's org (no org-specific Ids). Undefined when the org
   * doesn't have them: the suite then skips.
   */
  async resolveTarget(): Promise<Target2538 | undefined> {
    const [inst] = await this.sf.query<{ Id: string; Event__c: string }>(
      'SELECT Id, Event__c FROM Summit_Events_Instance__c '
      + `WHERE Event__r.Name = '${soql(UEP2538.event.name)}' AND Instance_Title__c = '${soql(UEP2538.instance.title)}' `
      + 'ORDER BY CreatedDate LIMIT 1',
    );
    this.target = inst ? { eventId: assertSfId(inst.Event__c), instanceId: assertSfId(inst.Id) } : undefined;
    return this.target;
  }

  /** Ids of Joe's TEST2538 registrations on the Winter event (read only). */
  async joeIds(): Promise<string[]> {
    if (!this.target) return [];
    const rows = await this.sf.query<{ Id: string }>(
      'SELECT Id FROM Summit_Events_Registration__c '
      + `WHERE Event__c = '${assertSfId(this.target.eventId)}' AND Registrant_Last_Name__c LIKE '${soql(UEP2538.joe.search)} %' ORDER BY Name`,
    );
    return rows.map((r) => r.Id);
  }

  /** Creates a registration on the test date with the given status (and a session when asked). */
  async createRegistration(status: RegStatus, opts: { first?: string; lastSuffix?: string; email?: string; session?: boolean } = {}): Promise<TestReg> {
    if (!TOKEN.test(this.token)) throw new Error(`Bad token ${this.token}`);
    if (!this.target) throw new Error('UEP-2538: call resolveTarget() first (the Winter event is not resolved).');
    const first = opts.first ?? 'QA';
    const last = `${this.token} ${opts.lastSuffix ?? status}`;
    const email = opts.email ?? `qa.autotest+uep2538.${status.toLowerCase().replace(/[^a-z0-9]/g, '')}.${Date.now()}@example.com`;
    if (!EMAIL.test(email)) throw new Error(`Unexpected test email "${email}"`);
    const id = await this.sf.create('Summit_Events_Registration__c', {
      Event__c: this.target.eventId,
      Event_Instance__c: this.target.instanceId,
      Status__c: status,
      Registrant_First_Name__c: first,
      Registrant_Last_Name__c: last,
      Registrant_Email__c: email,
    });
    this.ids.push(id);
    const reg: TestReg = { id, status, first, last, name: `${first} ${last}`, email };
    if (opts.session) {
      reg.sessionId = await this.sf.create('Summit_Events_Appointments__c', {
        Event_Registration__c: id,
        Appointment_Title__c: UEP2538.sessionTitle,
        Appointment_Status__c: 'Active',
      });
    }
    // Some org automation can move a new registration's status; put it back to what the test needs.
    const now = await this.state(id);
    if (now.Status__c !== status) await this.sf.update('Summit_Events_Registration__c', id, { Status__c: status });
    return reg;
  }

  async state(id: string): Promise<CheckInState> {
    const [r] = await this.sf.query<CheckInState>(
      `SELECT Id, Name, Status__c, Check_In_DateTime__c, Checked_In_By__c FROM Summit_Events_Registration__c WHERE Id = '${assertSfId(id)}'`,
    );
    return r;
  }

  async states(ids: readonly string[]): Promise<CheckInState[]> {
    if (!ids.length) return [];
    return this.sf.query<CheckInState>(
      'SELECT Id, Name, Status__c, Check_In_DateTime__c, Checked_In_By__c FROM Summit_Events_Registration__c '
      + `WHERE Id IN (${ids.map((i) => `'${assertSfId(i)}'`).join(',')}) ORDER BY Name`,
    );
  }

  async session(id: string): Promise<{ Checked_In__c: boolean; Check_In_DateTime__c: string | null }> {
    const [s] = await this.sf.query<{ Checked_In__c: boolean; Check_In_DateTime__c: string | null }>(
      `SELECT Checked_In__c, Check_In_DateTime__c FROM Summit_Events_Appointments__c WHERE Id = '${assertSfId(id)}'`,
    );
    return s;
  }

  async setSessionCheckedIn(id: string, checkedIn: boolean): Promise<void> {
    await this.sf.update('Summit_Events_Appointments__c', id, { Checked_In__c: checkedIn, Check_In_DateTime__c: checkedIn ? new Date().toISOString() : null });
  }

  /** Deletes this run's registrations (sessions are children). */
  async cleanup(): Promise<void> {
    const ids = this.ids.splice(0);
    if (process.env.KEEP_TEST_DATA === '1') return;
    const failures: string[] = [];
    for (const id of ids) {
      try {
        await this.sf.delete('Summit_Events_Registration__c', id);
      } catch (err) {
        failures.push(`${id}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    if (failures.length) throw new Error(`Cleanup left ${failures.length} registration(s) in ${ORG.label}:\n${failures.join('\n')}`);
  }

  async dispose(): Promise<void> {
    await this.sf.dispose();
  }
}
