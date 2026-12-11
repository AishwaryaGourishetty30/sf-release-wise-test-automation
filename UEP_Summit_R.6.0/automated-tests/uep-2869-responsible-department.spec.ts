/**
 * UEP-2869 — Orientation as a Responsible Department, and the field required (UEP-2869_Responsible_Department_Test_Cases.xlsx).
 * Picklist and layouts through the REST / Tooling API; "staff can't save with the department blank" in Lightning (one-time
 * frontdoor login as the run's user), as staff create and edit events. Data loads / API saves are out of scope for this run (user decision
 * 2026-11-17).
 */
import { expect, test, type Page } from '@playwright/test';
import { AdvancementApi, PREFIX } from './advancement.api';
import { LIGHTNING_SKIP, openLightning as open, skipUnlessFixtures } from './org';
import { UEP2869 } from './test-data';

skipUnlessFixtures('basicTemplateEventId');

const EVENT = 'Summit_Events__c';
const FIELD = UEP2869.field;
const LABEL = UEP2869.label;
const { newValue: ORIENTATION, existingValue: EXISTING, advancementValue: ADVANCEMENT } = UEP2869;

let api: AdvancementApi;
test.beforeAll(async () => { api = await AdvancementApi.connect(); });
test.afterAll(async () => {
  await api?.cleanup();
  await api?.dispose();
});

async function openLightning(page: Page, path: string): Promise<void> {
  test.skip(!(await open(page, path)), LIGHTNING_SKIP);
}

test.describe('UEP-2869 picklist and layouts @api', () => {
  test('UEP-2869-TC-001 Responsible Department has an active value Orientation', async () => {
    const f = await api.describeField(EVENT, FIELD);
    expect(f.picklistValues.find((v) => v.value === ORIENTATION)).toMatchObject({ label: ORIENTATION, active: true });
  });

  test('UEP-2869-TC-002 An event saves with Responsible Department = Orientation', async () => {
    const ev = await api.createEvent('2869 orientation', { [FIELD]: ORIENTATION });
    expect((await api.sf.get<Record<string, string>>(EVENT, ev.id, [FIELD]))[FIELD]).toBe(ORIENTATION);
  });

  for (const layout of UEP2869.layouts) {
    test(`UEP-2869-TC-003 Responsible Department is Required on "${layout}"`, async () => {
      const items = (await api.layoutSections(layout)).flatMap((s) => s.layoutColumns.flatMap((c) => c.layoutItems ?? []));
      expect(items.find((i) => i.field === FIELD)?.behavior).toBe('Required');
    });
  }

  test('UEP-2869-TC-004 An event that already has a department keeps it when other fields are edited', async () => {
    const ev = await api.createEvent('2869 keep', { [FIELD]: EXISTING });
    await api.sf.update(EVENT, ev.id, { Event_Short_Listing_Description__c: '<p>Edited by UEP-2869 TC-004.</p>' });
    expect((await api.sf.get<Record<string, string>>(EVENT, ev.id, [FIELD]))[FIELD]).toBe(EXISTING);
  });
});

test.describe('UEP-2869 staff cannot save with the department blank (Lightning) @ui', () => {
  test('UEP-2869-TC-005 New event: Save with Responsible Department blank is refused, naming the field', async ({ page }) => {
    await openLightning(page, `/lightning/o/${EVENT}/new`);
    const form = page.getByRole('dialog', { name: /New Summit Events/ });
    await expect(form.getByRole('combobox', { name: LABEL })).toBeVisible({ timeout: 90_000 });
    await expect(form.getByText(`*${LABEL}`), 'marked required').toBeVisible();
    await form.getByRole('textbox', { name: 'Event Name' }).fill(`${PREFIX} 2869 blank dept ${Date.now()}`);
    await form.getByRole('button', { name: 'Save', exact: true }).click();

    const snag = page.getByRole('dialog', { name: 'We hit a snag.' });
    await expect(snag).toBeVisible({ timeout: 30_000 });
    await expect(snag.getByRole('link', { name: LABEL }), 'error names Responsible Department').toBeVisible();
    await snag.getByRole('button', { name: 'Close error dialog' }).click();
    await expect(form.getByText('Complete this field.').first(), 'inline message').toBeVisible();
    await form.getByRole('button', { name: 'Cancel', exact: true }).click();
  });

  test('UEP-2869-TC-006 Edit event: clearing Responsible Department and saving is refused; the stored value stays', async ({ page }) => {
    const ev = await api.createEvent('2869 edit clear', { [FIELD]: ADVANCEMENT });
    await openLightning(page, `/lightning/r/${EVENT}/${ev.id}/edit`);
    const form = page.getByRole('dialog').last();
    const dept = form.getByRole('combobox', { name: LABEL });
    await expect(dept).toHaveText(new RegExp(ADVANCEMENT), { timeout: 90_000 });
    await dept.click();
    await page.getByRole('option', { name: '--None--' }).click();
    await form.getByRole('button', { name: 'Save', exact: true }).click();

    const snag = page.getByRole('dialog', { name: 'We hit a snag.' });
    await expect(snag).toBeVisible({ timeout: 30_000 });
    await expect(snag.getByRole('link', { name: LABEL })).toBeVisible();
    await snag.getByRole('button', { name: 'Close error dialog' }).click();
    await form.getByRole('button', { name: 'Cancel', exact: true }).click();
    expect((await api.sf.get<Record<string, string>>(EVENT, ev.id, [FIELD]))[FIELD]).toBe(ADVANCEMENT);
  });

  test('UEP-2869-TC-007 Edit event: changing the department to Orientation saves', async ({ page }) => {
    const ev = await api.createEvent('2869 edit orientation', { [FIELD]: ADVANCEMENT });
    await openLightning(page, `/lightning/r/${EVENT}/${ev.id}/edit`);
    const form = page.getByRole('dialog').last();
    const dept = form.getByRole('combobox', { name: LABEL });
    await expect(dept).toHaveText(new RegExp(ADVANCEMENT), { timeout: 90_000 });
    await dept.click();
    await page.getByRole('option', { name: ORIENTATION }).click();
    await form.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(form).toBeHidden({ timeout: 60_000 });
    await expect.poll(async () => (await api.sf.get<Record<string, string>>(EVENT, ev.id, [FIELD]))[FIELD], { timeout: 30_000 }).toBe(ORIENTATION);
  });
});

test.describe('UEP-2869 Advancement events work as before @ui', () => {
  test(`UEP-2869-TC-008 A public Advancement event (${ADVANCEMENT}) still opens its details page for guests`, async ({ page }) => {
    const ev = await api.createEvent('2869 advancement', { [FIELD]: ADVANCEMENT });
    const title = `${PREFIX} 2869 advancement ${Date.now()}`;
    const id = await api.createInstance(ev.id, title, ev.date);
    await page.goto(`events/detail?instanceId=${id}`);
    await expect(page.getByRole('main').getByText(title).first()).toBeVisible({ timeout: 90_000 });
  });
});
