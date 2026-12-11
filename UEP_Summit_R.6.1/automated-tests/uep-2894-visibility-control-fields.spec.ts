/**
 * UEP-2894 — Visibility fields on Events, Dates, Sessions and Ticket Types (UEP-2894_Visibility_Control_Fields_Test_Cases.xlsx).
 * Field metadata through the REST describe and Tooling API; access through FieldPermissions; the event record page and
 * the instance / session type / ticket type layouts; saves on throwaway QAR6A records; and the "switch off" check on the
 * Engage site as a logged-out guest. Skips when the org does not have the fields yet.
 */
import { expect, test } from '@playwright/test';
import { EventListPage } from '../../tests/uep-2614/event-list.page';
import { PREFIX, newEmail } from '../../UEP_Summit_R.6.0/automated-tests/advancement.api';
import { skipUnlessFixtures } from '../../UEP_Summit_R.6.0/automated-tests/org';
import { GuestRegistration } from './registration.page';
import { NOT_A_GROUP, UEP2894, VALUE_SET } from './test-data';
import { VisibilityApi } from './visibility.api';

const FIELDS = UEP2894.fields;
const MULTI = FIELDS.filter((f) => f.kind === 'multiselect');
const ENFORCE = FIELDS.find((f) => f.api === 'Enforce_Visibility__c')!;
const devName = (api: string) => api.replace(/__c$/, '');
const values = (multi: string | null | undefined) => (multi ? multi.split(';').sort() : []);
const SAMPLE = UEP2894.sample.join(';');

let api: VisibilityApi;
test.beforeAll(async () => {
  api = await VisibilityApi.connect();
  const missing = await api.missingFields(FIELDS);
  test.skip(missing.length > 0, `UEP-2894 is not deployed in this org (missing ${missing.join(', ')}).`);
});
test.afterAll(async () => {
  await api?.cleanup();
  await api?.dispose();
});

test.describe('UEP-2894 field metadata @api', () => {
  test('UEP-2894-TC-001 All five fields exist with the label and type in the AC', async () => {
    for (const spec of FIELDS) {
      const f = await api.describeField(spec.object, spec.api);
      expect.soft(f.label, `${spec.object}.${spec.api} label`).toBe(spec.label);
      expect.soft(f.type, `${spec.object}.${spec.api} type`).toBe(spec.kind === 'checkbox' ? 'boolean' : 'multipicklist');
    }
  });

  test('UEP-2894-TC-002 The four multi-selects use the Visibility Groups list (25 values, restricted, 4 visible lines)', async () => {
    for (const spec of MULTI) {
      const where = `${spec.object}.${spec.api}`;
      const f = await api.describeField(spec.object, spec.api);
      expect.soft(f.picklistValues.filter((v) => v.active), `${where} values`).toHaveLength(25);
      expect.soft(f.restrictedPicklist, `${where} restricted`).toBe(true);
      const meta = await api.fieldMetadata(spec.object, devName(spec.api)) as { visibleLines: number; valueSet: { valueSetName: string | null } };
      expect.soft(meta.valueSet.valueSetName, `${where} value set`).toBe(VALUE_SET.name);
      expect.soft(meta.visibleLines, `${where} visible lines`).toBe(4);
    }
  });

  test('UEP-2894-TC-003 Help text is word for word as written in the AC', async () => {
    for (const spec of FIELDS) {
      const text = await api.fieldText(spec.object, [devName(spec.api)]);
      expect.soft(text.get(devName(spec.api))?.InlineHelpText, `${spec.object}.${spec.api} help text`).toBe(spec.help);
    }
  });

  test('UEP-2894-TC-004 Descriptions are word for word as written in the AC', async () => {
    for (const spec of FIELDS) {
      const text = await api.fieldText(spec.object, [devName(spec.api)]);
      expect.soft(text.get(devName(spec.api))?.Description, `${spec.object}.${spec.api} description`).toBe(spec.description);
    }
  });
});

test.describe('UEP-2894 Enforce Visibility default @api', () => {
  test('UEP-2894-TC-005 Enforce Visibility defaults to unchecked and is unchecked on every existing event', async () => {
    const f = await api.describeField(ENFORCE.object, ENFORCE.api) as unknown as { defaultValue: unknown };
    expect.soft(f.defaultValue, 'default').toBe(false);
    const checked = await api.sf.count(`SELECT COUNT() FROM ${ENFORCE.object} WHERE ${ENFORCE.api} = true`);
    expect(checked, 'events with Enforce Visibility checked').toBe(0);
  });

  test('UEP-2894-TC-006 A new event saved without touching Enforce Visibility has it unchecked', async () => {
    skipUnlessFixtures('basicTemplateEventId');
    const event = await api.createEvent('2894 default');
    const saved = await api.sf.get<Record<string, unknown>>(ENFORCE.object, event.id, [ENFORCE.api]);
    expect(saved[ENFORCE.api]).toBe(false);
  });
});

test.describe('UEP-2894 access and page placement @api', () => {
  const qualified = FIELDS.map((f) => `${f.object}.${f.api}`);

  test('UEP-2894-TC-007 Event managers (Summit Events Admin) can read and edit all five fields', async () => {
    const grants = await api.fieldGrants(qualified);
    for (const field of qualified) {
      const g = grants.find((x) => x.field === field && x.holder === UEP2894.adminPermissionSet);
      expect.soft(g?.read, `${UEP2894.adminPermissionSet} reads ${field}`).toBe(true);
      expect.soft(g?.edit, `${UEP2894.adminPermissionSet} edits ${field}`).toBe(true);
    }
  });

  test('UEP-2894-TC-008 Guests and registrants (site guest and external users) get no access to the five fields', async () => {
    const grants = await api.fieldGrants(qualified);
    const external = grants.filter((g) => (g.isProfile && g.userType !== 'Standard')
      || /guest|community|customer|partner|portal/i.test(g.license ?? ''));
    expect(external.map((g) => `${g.holder} → ${g.field}`), 'external / guest grants').toEqual([]);
  });

  test('UEP-2894-TC-009 The fields are on the event record page and the instance, session type and ticket type layouts, editable', async () => {
    for (const place of UEP2894.placement) {
      if ('recordPage' in place) {
        const sections = await api.recordPageSections(place.recordPage);
        const onPage = new Map([...sections.values()].flat().map((f) => [f.field, f.behavior]));
        for (const field of place.fields) {
          expect.soft(onPage.has(field), `${field} on ${place.recordPage}`).toBe(true);
          expect.soft(onPage.get(field), `${field} editable on ${place.recordPage}`).not.toBe('readonly');
        }
      } else {
        const items = await api.layoutFields(place.object, place.layout);
        for (const field of place.fields) {
          const item = items.find((i) => i.field === field);
          expect.soft(item, `${field} on ${place.layout}`).toBeDefined();
          expect.soft(item?.behavior, `${field} editable on ${place.layout}`).toBe('Edit');
        }
      }
    }
  });
});

test.describe('UEP-2894 saving values @api', () => {
  skipUnlessFixtures('basicTemplateEventId');
  let eventId: string;
  let instanceId: string;
  let sessionTypeId: string;
  let ticketTypeId: string;

  test.beforeAll(async () => {
    const event = await api.createEvent('2894 save');
    eventId = event.id;
    instanceId = await api.createInstance(eventId, `${PREFIX} 2894 save`, event.date);
    sessionTypeId = await api.createSessionType(eventId, UEP2894.sessionTitle);
    ticketTypeId = await api.createTicketType(eventId, UEP2894.ticket.name, UEP2894.ticket.price);
  });

  const record = (object: string) => ({
    Summit_Events__c: eventId,
    Summit_Events_Instance__c: instanceId,
    Summit_Events_Appointment_Type__c: sessionTypeId,
    Summit_Events_Ticket_Type__c: ticketTypeId,
  })[object]!;

  test('UEP-2894-TC-010 Each multi-select saves and reads back several groups; Enforce Visibility can be checked and unchecked', async () => {
    for (const spec of MULTI) {
      await api.sf.update(spec.object, record(spec.object), { [spec.api]: SAMPLE });
      const saved = await api.sf.get<Record<string, string | null>>(spec.object, record(spec.object), [spec.api]);
      expect.soft(values(saved[spec.api]), `${spec.object}.${spec.api}`).toEqual([...UEP2894.sample].sort());
    }
    for (const value of [true, false]) {
      await api.sf.update(ENFORCE.object, eventId, { [ENFORCE.api]: value });
      const saved = await api.sf.get<Record<string, boolean>>(ENFORCE.object, eventId, [ENFORCE.api]);
      expect.soft(saved[ENFORCE.api], `Enforce Visibility = ${value}`).toBe(value);
    }
  });

  test('UEP-2894-TC-011 A value that is not on the Visibility Groups list is refused on every multi-select', async () => {
    for (const spec of MULTI) {
      const r = await api.tryUpdate(spec.object, record(spec.object), { [spec.api]: NOT_A_GROUP });
      expect.soft(r.error, `${spec.object}.${spec.api} refuses "${NOT_A_GROUP}"`).toMatch(/bad value for restricted picklist/i);
    }
  });
});

test.describe('UEP-2894 switch off works as today (Engage, logged-out guest) @ui', () => {
  skipUnlessFixtures('basicTemplateEventId');
  let title: string;
  let date: string;
  let instanceId: string;
  let sessionTypeId: string;

  test.beforeAll(async () => {
    // Groups set everywhere but Enforce Visibility left unchecked: nothing may change for a guest.
    const event = await api.createEvent('2894 switch off', { Visibility_Control__c: SAMPLE });
    title = `${PREFIX} 2894 switch off ${Date.now()}`;
    date = event.date;
    instanceId = await api.createInstance(event.id, title, date, { Visibility_Control_Override__c: UEP2894.instanceOverride.join(';') });
    sessionTypeId = await api.createSessionType(event.id, UEP2894.sessionTitle, { Visibility_Control__c: SAMPLE });
    const saved = await api.sf.get<Record<string, unknown>>('Summit_Events__c', event.id, ['Enforce_Visibility__c']);
    expect(saved.Enforce_Visibility__c, 'Enforce Visibility unchecked').toBe(false);
  });

  test('UEP-2894-TC-012 An event with visibility groups but Enforce Visibility unchecked is listed on /engage/events for a guest', async ({ page }) => {
    const list = new EventListPage(page);
    await page.goto('events');
    await expect(list.monthTitle).toHaveText(/^[A-Z][a-z]+ \d{4}$/, { timeout: 60_000 });
    await list.showMonthOf(date);
    await expect(list.card(title), 'event card shown to a guest').toBeVisible({ timeout: 60_000 });
  });

  test('UEP-2894-TC-013 A guest can open its registration form', async ({ page }) => {
    await new GuestRegistration(page).open(instanceId);
  });

  test('UEP-2894-TC-014 A guest registers end to end, choosing the session that has visibility groups, and the registration is saved in Salesforce', async ({ page }) => {
    const email = newEmail('v2894');
    api.trackRegistrant(email);
    const { sessionOffered } = await new GuestRegistration(page).register(instanceId, UEP2894.registrant, email, UEP2894.sessionTitle);
    expect.soft(sessionOffered, 'session with Visibility Control offered to the guest').toBe(true);

    let registration: { Id: string; Status__c: string } | undefined;
    await expect(async () => {
      registration = await api.registrationByEmail(email);
      expect(registration, `registration for ${email}`).toBeDefined();
    }).toPass({ timeout: 60_000 });
    const detail = await api.registrationDetail(registration!.Id);
    expect.soft(detail.Event_Instance__c, 'registered on the test instance').toBe(instanceId);
    expect.soft(detail.Registrant_Last_Name__c, 'registrant').toBe(UEP2894.registrant.last);
    expect.soft(registration!.Status__c, 'status').toBe('Registered');
    expect.soft(await api.appointmentTypesOf(registration!.Id), 'chosen session saved').toContain(sessionTypeId);
  });
});
