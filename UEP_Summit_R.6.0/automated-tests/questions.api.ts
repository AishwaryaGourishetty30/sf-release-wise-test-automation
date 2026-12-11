import { SalesforceApi, assertSfId } from '../../tests/support/salesforce-api';
import { connectOrg, fixture, messageOf } from './org';
import { ORG } from './test-data';

export type QuestionFields = Record<string, unknown>;

/** Result of a create or update attempt: the record id, or the error Salesforce returned. */
export interface SaveResult {
  id?: string;
  error?: string;
}

const EMAIL = /^qa\.autotest\+r6q\.[a-z0-9]+\.\d+@example\.com$/;

/** Every registrant the questions suites create uses this shape, so cleanup can never touch other data. */
export function newEmail(tag: string): string {
  return `qa.autotest+r6q.${tag}.${Date.now()}@example.com`;
}

function assertTestEmail(email: string): string {
  if (!EMAIL.test(email)) throw new Error(`Unexpected test email "${email}"`);
  return email;
}

/**
 * Salesforce API helper for the R.6.0 custom-questions suites, on the org's questions fixture event
 * (fixtures.questionsEventId in test-data.ts). Guard the spec with skipUnlessFixtures('questionsEventId', ...).
 */
export class QuestionsApi {
  private readonly questions: string[] = [];
  private readonly emails: string[] = [];

  private constructor(readonly sf: SalesforceApi) {}

  static async connect(): Promise<QuestionsApi> {
    return new QuestionsApi(await connectOrg());
  }

  private get eventId(): string {
    return assertSfId(fixture('questionsEventId'));
  }

  /**
   * Tries to create a throwaway Summit Events Question on the QA event; anything created is deleted in cleanup.
   * Created hidden (Is Visible unticked, no default) so it never shows on, or saves from, the QA event's form.
   */
  async tryCreateQuestion(fields: QuestionFields): Promise<SaveResult> {
    try {
      const id = await this.sf.create('Summit_Events_Question__c', {
        Event__c: this.eventId, Is_Visible__c: false, Display_Order__c: 500, Registrant_Type__c: 'Registrant',
        ...fields,
      });
      this.questions.push(id);
      return { id };
    } catch (err) {
      return { error: messageOf(err) };
    }
  }

  async tryUpdateQuestion(id: string, fields: QuestionFields): Promise<SaveResult> {
    try {
      await this.sf.update('Summit_Events_Question__c', id, fields);
      return { id };
    } catch (err) {
      return { error: messageOf(err) };
    }
  }

  async questionId(label: string): Promise<string> {
    const [q] = await this.sf.query<{ Id: string }>(
      `SELECT Id FROM Summit_Events_Question__c WHERE Event__c = '${this.eventId}' AND Question_Label__c = '${label.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`,
    );
    if (!q) throw new Error(`${ORG.label}: no question "${label}" on the questions fixture event ${this.eventId}`);
    return q.Id;
  }

  /** Any question on another event (read only), for the "controller on another event" checks. */
  async questionOnAnotherEvent(): Promise<string> {
    const [q] = await this.sf.query<{ Id: string }>(
      `SELECT Id FROM Summit_Events_Question__c WHERE Event__c != '${this.eventId}' LIMIT 1`,
    );
    if (!q) throw new Error(`${ORG.label}: no Summit Events Question on any other event; these checks need one (any event).`);
    return q.Id;
  }

  async calculatedRegistrationField(): Promise<string> {
    const d = await this.sf.describe('Summit_Events_Registration__c') as unknown as {
      fields: { name: string; calculated: boolean; type: string }[];
    };
    const field = d.fields.find((f) => f.calculated && f.type === 'string');
    if (!field) throw new Error(`${ORG.label}: Summit_Events_Registration__c has no text formula field to test with`);
    return field.name;
  }

  track(email: string): void {
    if (!this.emails.includes(email)) this.emails.push(assertTestEmail(email));
  }

  async host(email: string): Promise<Record<string, unknown> & { Id: string; Name: string; Status__c: string }> {
    const [r] = await this.sf.query<Record<string, unknown> & { Id: string; Name: string; Status__c: string }>(
      `SELECT FIELDS(ALL) FROM Summit_Events_Registration__c WHERE Registrant_Email__c = '${assertTestEmail(email)}' `
      + 'AND Guest_Host__c = null ORDER BY CreatedDate DESC LIMIT 1',
    );
    if (!r) throw new Error(`No registration saved for ${email}`);
    return r;
  }

  async guests(hostId: string): Promise<(Record<string, unknown> & { Id: string; Registrant_First_Name__c: string })[]> {
    return this.sf.query(
      `SELECT FIELDS(ALL) FROM Summit_Events_Registration__c WHERE Guest_Host__c = '${assertSfId(hostId)}' ORDER BY Name LIMIT 20`,
    );
  }

  async fieldText(fields: readonly string[]): Promise<Record<string, { help: string; description: string }>> {
    const rows = await this.sf.query<{ DeveloperName: string; InlineHelpText: string; Description: string }>(
      'SELECT DeveloperName, InlineHelpText, Description FROM CustomField '
      + "WHERE EntityDefinition.QualifiedApiName = 'Summit_Events_Question__c' "
      + `AND DeveloperName IN (${fields.map((f) => `'${f.replace(/[^A-Za-z0-9_]/g, '')}'`).join(',')})`,
      true,
    );
    return Object.fromEntries(rows.map((r) => [r.DeveloperName, { help: r.InlineHelpText, description: r.Description }]));
  }

  async cleanup(): Promise<void> {
    const questions = this.questions.splice(0);
    const emails = this.emails.splice(0);
    if (process.env.KEEP_TEST_DATA === '1') return;
    // Every record gets its own attempt: one failed delete must not leave the rest behind.
    const failures: string[] = [];
    const attempt = async (what: string, run: () => Promise<void>) => {
      try {
        await run();
      } catch (err) {
        failures.push(`${what}: ${err instanceof Error ? err.message : String(err)}`);
      }
    };
    // Dependants first: a question can be another's controller.
    for (const id of questions.reverse()) await attempt(`question ${id}`, () => this.sf.delete('Summit_Events_Question__c', id));
    for (const email of emails) {
      await attempt(`registrations of ${email}`, async () => {
        const hosts = await this.sf.query<{ Id: string }>(
          `SELECT Id FROM Summit_Events_Registration__c WHERE Registrant_Email__c = '${email}' AND Guest_Host__c = null`,
        );
        for (const h of hosts) {
          for (const g of await this.guests(h.Id)) await this.deleteRegistration(g.Id);
          await this.deleteRegistration(h.Id);
        }
      });
    }
    if (failures.length) throw new Error(`Cleanup left ${failures.length} item(s) in ${ORG.label}:\n${failures.join('\n')}`);
  }

  /** Ticket lines (ticketed event) look up the registration and block its delete, so they go first. */
  private async deleteRegistration(id: string): Promise<void> {
    const lines = await this.sf.query<{ Id: string }>(
      `SELECT Id FROM Summit_Events_Registration_Ticket__c WHERE Event_Registration__c = '${assertSfId(id)}'`,
    );
    for (const line of lines) await this.sf.delete('Summit_Events_Registration_Ticket__c', line.Id);
    await this.sf.delete('Summit_Events_Registration__c', id);
  }

  async dispose(): Promise<void> {
    await this.sf.dispose();
  }
}
