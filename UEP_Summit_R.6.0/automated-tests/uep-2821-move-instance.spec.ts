/**
 * UEP-2821 — An Event Instance can be moved to a different Event (UEP-2821_Move_Instance_Test_Cases.xlsx).
 * Reparenting rules through the REST / Tooling API on throwaway events; the move itself in Lightning (one-time frontdoor
 * login); the moved instance's visibility on the Engage events list as a logged-out guest.
 */
import { expect, test } from '@playwright/test';
import { EventListPage } from '../../tests/uep-2614/event-list.page';
import { AdvancementApi, PREFIX } from './advancement.api';
import { LIGHTNING_SKIP, openLightning, skipUnlessFixtures } from './org';
import { UEP2821 } from './test-data';

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

skipUnlessFixtures('basicTemplateEventId');

const INSTANCE = 'Summit_Events_Instance__c';
const MOVE_MESSAGE = UEP2821.moveMessage;

let api: AdvancementApi;
test.beforeAll(async () => { api = await AdvancementApi.connect(); });
test.afterAll(async () => {
  await api?.cleanup();
  await api?.dispose();
});

/** Two events on the same date (instances must fall inside the event dates). */
async function events(label: string, from: Record<string, unknown> = {}, to: Record<string, unknown> = {}) {
  const a = await api.createEvent(`2821 ${label} from`, from);
  const b = await api.createEvent(`2821 ${label} to`, to);
  return { a, b };
}

test.describe('UEP-2821 move rules @api', () => {
  test('UEP-2821-TC-001 The Instance Event field (master-detail) allows reparenting', async () => {
    const meta = await api.fieldMetadata(INSTANCE, 'Event') as { type: string; reparentableMasterDetail: boolean | null };
    expect(meta.type).toBe('MasterDetail');
    expect(meta.reparentableMasterDetail).toBe(true);
  });

  test('UEP-2821-TC-002 A Draft instance moves to an Active event; it is under the new event and gone from the old one', async () => {
    const { a, b } = await events('draft to active');
    const id = await api.createInstance(a.id, `${PREFIX} 2821 draft`, a.date, { Active_Status__c: 'Draft' });
    expect((await api.tryUpdate(INSTANCE, id, { Event__c: b.id })).error).toBeUndefined();
    expect((await api.instance(id)).Event__c).toBe(b.id);
    expect(await api.instanceIdsOf(a.id), 'old event').not.toContain(id);
    expect(await api.instanceIdsOf(b.id), 'new event').toContain(id);
  });

  test('UEP-2821-TC-003 A cloned instance can be saved, then moved to a different event', async () => {
    const { a, b } = await events('clone');
    const source = await api.createInstance(a.id, `${PREFIX} 2821 source`, a.date, { Active_Status__c: 'Draft' });
    const fields = await api.sf.get<Record<string, unknown>>(INSTANCE, source, [
      'Instance_Title__c', 'Instance_Start_Date__c', 'Instance_End_Date__c', 'Instance_Start_Time__c', 'Instance_End_Time__c',
      'Instance_Time_Zone__c', 'Capacity__c', 'Location_Title_Override__c', 'Active_Status__c',
    ]);
    delete fields.attributes;
    delete fields.Id;
    const clone = await api.sf.create(INSTANCE, { ...fields, Event__c: a.id, Instance_Title__c: `${PREFIX} 2821 clone` });
    expect((await api.tryUpdate(INSTANCE, clone, { Event__c: b.id })).error).toBeUndefined();
    expect((await api.instance(clone)).Event__c).toBe(b.id);
    expect((await api.instance(source)).Event__c, 'source stays').toBe(a.id);
  });

  for (const target of UEP2821.movableTargets) {
    test(`UEP-2821-TC-004 A Planning instance moves to a ${target} event`, async () => {
      const { a, b } = await events(`planning to ${target}`, {}, { Event_Status__c: target });
      const id = await api.createInstance(a.id, `${PREFIX} 2821 planning`, a.date, { Active_Status__c: 'Planning' });
      expect((await api.tryUpdate(INSTANCE, id, { Event__c: b.id })).error).toBeUndefined();
      expect((await api.instance(id)).Event__c).toBe(b.id);
    });
  }

  for (const status of UEP2821.lockedInstanceStatuses) {
    test(`UEP-2821-TC-005 An instance with status ${status} cannot be moved`, async () => {
      const { a, b } = await events(`${status} instance`);
      const id = await api.createInstance(a.id, `${PREFIX} 2821 ${status}`, a.date, { Active_Status__c: status });
      expect((await api.tryUpdate(INSTANCE, id, { Event__c: b.id })).error).toBe(MOVE_MESSAGE);
      expect((await api.instance(id)).Event__c).toBe(a.id);
    });
  }

  for (const status of UEP2821.closedEventStatuses) {
    test(`UEP-2821-TC-006 A Draft instance cannot be moved to a ${status} event`, async () => {
      const { a, b } = await events(`to ${status}`, {}, { Event_Status__c: status });
      const id = await api.createInstance(a.id, `${PREFIX} 2821 to ${status}`, a.date, { Active_Status__c: 'Draft' });
      expect((await api.tryUpdate(INSTANCE, id, { Event__c: b.id })).error).toBe(MOVE_MESSAGE);
      expect((await api.instance(id)).Event__c).toBe(a.id);
    });
  }

  test('UEP-2821-TC-007 Editing a saved instance without changing the Event is not affected by the move rule', async () => {
    const a = await api.createEvent('2821 no move');
    const id = await api.createInstance(a.id, `${PREFIX} 2821 no move`, a.date);
    expect((await api.tryUpdate(INSTANCE, id, { Capacity__c: 60 })).error).toBeUndefined();
  });
});

test.describe('UEP-2821 move in Lightning @ui', () => {
  test('UEP-2821-TC-008 A Coordinator changes the Event on a saved instance in the edit form and saves', async ({ page }) => {
    const { a, b } = await events('lightning');
    const id = await api.createInstance(a.id, `${PREFIX} 2821 lightning`, a.date, { Active_Status__c: 'Draft' });
    test.skip(!(await openLightning(page, `/lightning/r/${INSTANCE}/${id}/edit`)), LIGHTNING_SKIP);

    // A flow renames events to "FY27 | <name> | <department>", so match on the name part.
    const form = page.getByRole('dialog').last();
    const lookup = form.getByRole('combobox', { name: 'Event', exact: true });
    await expect(lookup).toHaveValue(new RegExp(escape(a.name)), { timeout: 90_000 });
    await form.getByRole('button', { name: 'Clear Event Selection' }).click();
    await lookup.fill(b.name);
    await page.getByRole('option').filter({ hasText: b.name }).first().click();
    await expect(lookup).toHaveValue(new RegExp(escape(b.name)));
    await form.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(form).toBeHidden({ timeout: 60_000 });
    await expect.poll(async () => (await api.instance(id)).Event__c, { timeout: 30_000 }).toBe(b.id);
  });
});

test.describe('UEP-2821 moved instance follows the new event\'s public / private setting @ui', () => {
  test('UEP-2821-TC-009 Moved to a private event it is no longer listed; moved to a public event it is', async ({ page }) => {
    const pub = await api.createEvent('2821 public');
    const priv = await api.createEvent('2821 private', { Private_Event__c: true });
    const stamp = Date.now();
    const toPrivate = `${PREFIX} 2821 to private ${stamp}`;
    const toPublic = `${PREFIX} 2821 to public ${stamp}`;
    const x = await api.createInstance(pub.id, toPrivate, pub.date, { Active_Status__c: 'Draft' });
    const y = await api.createInstance(priv.id, toPublic, priv.date, { Active_Status__c: 'Draft' });
    await api.sf.update(INSTANCE, x, { Event__c: priv.id });
    await api.sf.update(INSTANCE, y, { Event__c: pub.id });
    await api.sf.update(INSTANCE, x, { Active_Status__c: 'Active' });
    await api.sf.update(INSTANCE, y, { Active_Status__c: 'Active' });

    const list = new EventListPage(page);
    // The public one loading proves the month has rendered before checking the private one is absent.
    await list.openCard(toPublic, pub.date);
    await expect(list.card(toPrivate)).toHaveCount(0);
  });
});
