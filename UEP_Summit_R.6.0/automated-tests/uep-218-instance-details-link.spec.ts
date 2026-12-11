/**
 * UEP-218 — Instance Details Page Link on the Event Instance (UEP-218_Instance_Details_Page_Link_Test_Cases.xlsx).
 * Field spec and layout through the Tooling API; values on throwaway events through the REST API; the link itself opened
 * on the Engage site as a logged-out guest and compared with the More Info button on the events list.
 * Permission-set / Marketing Cloud user access is out of scope for this run (user decision 2026-11-17).
 */
import { expect, test } from '@playwright/test';
import { EventListPage } from '../../tests/uep-2614/event-list.page';
import { AdvancementApi, PREFIX } from './advancement.api';
import { skipUnlessFixtures } from './org';
import { ORG, THROWAWAY_EVENT, UEP218 } from './test-data';

skipUnlessFixtures('basicTemplateEventId');

const OBJECT = 'Summit_Events_Instance__c';
const FIELD = 'Instance_Details_Page_Link__c';
const ALT_URL = UEP218.alternateUrl;

let api: AdvancementApi;
/** Expected link for an instance id, from Summit Events Settings (the rule in the AC). */
let expectedLink: (id: string) => string;

test.beforeAll(async () => {
  api = await AdvancementApi.connect();
});

/**
 * Reads Summit Events Settings for the link rule. It must point at this org's own site, or the link checks would
 * compare against the wrong site. Only the link groups call it, so the field-definition checks never depend on it.
 */
async function loadLinkRule(): Promise<void> {
  const { base, path } = await api.siteBaseUrl();
  expect(base, 'Summit Events Settings: Experience Site Base URL').toBeTruthy();
  expect(`${base!.replace(/\/$/, '')}/`, `${ORG.label} Experience Site Base URL`).toBe(ORG.engageUrl);
  expectedLink = (id) => `${base!.replace(/\/$/, '')}/${path || UEP218.defaultEventsPath}/detail?instanceId=${id}`;
}
test.afterAll(async () => {
  await api?.cleanup();
  await api?.dispose();
});

test.describe('UEP-218 field definition @api', () => {
  test('UEP-218-TC-001 Instance Details Page Link exists as a Text formula with the AC label, help text and description', async () => {
    const f = await api.describeField(OBJECT, FIELD);
    expect(f.label).toBe(UEP218.label);
    expect(f.type, 'Text').toBe('string');
    expect(f.calculated, 'formula').toBe(true);
    expect(f.inlineHelpText).toBe(UEP218.help);
    const text = await api.fieldText(OBJECT, ['Instance_Details_Page_Link']);
    expect(text.get('Instance_Details_Page_Link')?.Description).toBe(UEP218.description);
  });

  test('UEP-218-TC-002 The formula follows Summit Events Settings (no org-specific address), returns a plain address', async () => {
    const f = await api.describeField(OBJECT, FIELD);
    const formula = f.calculatedFormula ?? '';
    expect(formula).toContain('$Setup.Summit_Events_Settings__c.Experience_Site_Base_URL__c');
    expect(formula).toContain('$Setup.Summit_Events_Settings__c.Experience_Events_Path__c');
    expect(formula, 'no hard-coded site host').not.toMatch(/my\.site\.com|salesforce\.com|bu\.edu/i);
    expect(formula, 'no link markup').not.toMatch(/HYPERLINK/i);
  });

  test('UEP-218-TC-003 The field is on the Instance Default Layout, Information section, right after Registration Link', async () => {
    const sections = await api.layoutSections(UEP218.layout);
    const info = sections.find((s) => s.label === UEP218.section);
    expect(info, `${UEP218.section} section`).toBeDefined();
    const column = info!.layoutColumns.map((c) => (c.layoutItems ?? []).map((i) => i.field)).find((c) => c.includes(UEP218.previousField));
    expect(column, `${UEP218.previousField} is in the ${UEP218.section} section`).toBeDefined();
    expect(column![column!.indexOf(UEP218.previousField) + 1], `next field after ${UEP218.previousField}`).toBe(FIELD);
  });

  test('UEP-218-TC-004 The field can be used as a report / list view column (filterable, sortable)', async () => {
    const f = await api.describeField(OBJECT, FIELD);
    expect(f.filterable, 'filterable').toBe(true);
    expect(f.sortable, 'sortable').toBe(true);
  });
});

test.describe('UEP-218 link value @api', () => {
  test.beforeAll(loadLinkRule);

  test('UEP-218-TC-005 A public single-level instance gets base URL / events / detail?instanceId=<18-char Id>, plain https text', async () => {
    const event = await api.createEvent('218 link');
    const id = await api.createInstance(event.id, `${PREFIX} 218 link`, event.date);
    const link = (await api.instance(id)).Instance_Details_Page_Link__c;
    expect(link).toBe(expectedLink(id));
    expect(id, '18-character Id').toHaveLength(18);
    expect(link).toMatch(/^https:\/\/\S+$/);
    expect(link, 'no markup').not.toMatch(/[<>"]/);
  });

  test('UEP-218-TC-006 Each instance of a multi-instance event has its own link', async () => {
    const event = await api.createEvent('218 multi instance');
    const ids = [
      await api.createInstance(event.id, `${PREFIX} 218 day A`, event.date),
      await api.createInstance(event.id, `${PREFIX} 218 day B`, event.date),
    ];
    const links = await Promise.all(ids.map(async (id) => (await api.instance(id)).Instance_Details_Page_Link__c));
    expect(links).toEqual(ids.map(expectedLink));
    expect(new Set(links).size).toBe(2);
  });

  test('UEP-218-TC-007 Blank for a multi-level event', async () => {
    const event = await api.createEvent('218 multi level', {
      Multi_Level_Event__c: true, Multi_Level_Registration_URL__c: UEP218.multiLevelRegistrationPath,
    });
    const id = await api.createInstance(event.id, `${PREFIX} 218 multi level`, event.date);
    expect((await api.instance(id)).Instance_Details_Page_Link__c).toBeNull();
  });

  test('UEP-218-TC-008 Blank when the event has an Alternate Registration URL', async () => {
    const event = await api.createEvent('218 event alt url', { Alternate_Registration_URL__c: ALT_URL });
    const id = await api.createInstance(event.id, `${PREFIX} 218 event alt url`, event.date);
    expect((await api.instance(id)).Instance_Details_Page_Link__c).toBeNull();
  });

  test('UEP-218-TC-009 Blank when the instance has an Alternate Registration URL Override; back when it is cleared', async () => {
    const event = await api.createEvent('218 instance alt url');
    const id = await api.createInstance(event.id, `${PREFIX} 218 instance alt url`, event.date,
      { Alternate_Registration_URL_Override__c: ALT_URL });
    expect((await api.instance(id)).Instance_Details_Page_Link__c, 'with override').toBeNull();
    await api.sf.update(OBJECT, id, { Alternate_Registration_URL_Override__c: null });
    expect((await api.instance(id)).Instance_Details_Page_Link__c, 'override cleared').toBe(expectedLink(id));
  });
});

test.describe('UEP-218 link on the Engage site (guest) @ui', () => {
  let instanceId: string;
  let title: string;
  let date: string;
  let link: string;

  test.beforeAll(async () => {
    await loadLinkRule();
    const event = await api.createEvent('218 guest');
    title = `${PREFIX} 218 guest ${Date.now()}`;
    date = event.date;
    instanceId = await api.createInstance(event.id, title, date);
    link = (await api.instance(instanceId)).Instance_Details_Page_Link__c!;
  });

  test('UEP-218-TC-010 Pasting the link into a browser as a guest opens that instance\'s details page (date, time, location)', async ({ page }) => {
    await page.goto(link);
    const main = page.getByRole('main');
    await expect(main.getByText(title).first()).toBeVisible({ timeout: 90_000 });
    await expect(main.getByText(THROWAWAY_EVENT.location).first(), 'location').toBeVisible();
    await expect(main.getByText(THROWAWAY_EVENT.startTimeShown).first(), 'start time').toBeVisible();
    const [y, m, d] = date.split('-').map(Number);
    const month = new Date(y, m - 1, d).toLocaleString('en-US', { month: 'long' });
    const short = month.slice(0, 3);
    await expect(main.getByText(new RegExp(`(${month}|${short})\\.?\\s+${d}\\b`)).first(), 'date').toBeVisible();
    expect(page.url()).toBe(link);
  });

  test('UEP-218-TC-011 The link matches the More Info button for that instance on the events list', async ({ page }) => {
    const list = new EventListPage(page);
    const card = await list.openCard(title, date);
    const href = await card.getByRole('link', { name: /^More info for/ }).getAttribute('href');
    expect(new URL(href!, page.url()).toString()).toBe(link);
  });
});
