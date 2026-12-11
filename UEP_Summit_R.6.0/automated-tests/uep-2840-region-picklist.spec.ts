/**
 * UEP-2840 — More Region picklist values, Mid-West shown as Midwest (UEP-2840_Region_Picklist_Test_Cases.xlsx).
 * Picklists through the REST describe on Summit Events (Region / Area) and Instance (Region Override / Area Override);
 * saves on throwaway events; the Region filter on the public events calendar (/engage/events) as a logged-out guest.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { EventListPage } from '../../tests/uep-2614/event-list.page';
import { AdvancementApi, PREFIX, dependentValues, type DescribeField } from './advancement.api';
import { skipUnlessFixtures } from './org';
import { UEP2840 } from './test-data';

skipUnlessFixtures('basicTemplateEventId');

const ORDER = UEP2840.order;
const NEW_VALUES = UEP2840.newValues;
const UNCHANGED = UEP2840.unchanged;
const MW = UEP2840.midwest;

let api: AdvancementApi;
test.beforeAll(async () => { api = await AdvancementApi.connect(); });
test.afterAll(async () => {
  await api?.cleanup();
  await api?.dispose();
});

const active = (f: DescribeField) => f.picklistValues.filter((v) => v.active);

for (const { object, region: regionField, area: areaField, label } of UEP2840.pickers) {
  test.describe(`UEP-2840 ${label} @api`, () => {
    let region: DescribeField;
    let area: DescribeField;
    test.beforeAll(async () => {
      region = await api.describeField(object, regionField);
      area = await api.describeField(object, areaField);
    });

    test(`UEP-2840-TC-001 ${label} has the 5 new values`, () => {
      const values = active(region).map((v) => v.value);
      for (const v of NEW_VALUES) expect.soft(values, v).toContain(v);
    });

    test(`UEP-2840-TC-002 ${label}: Mid-West shows as Midwest, stored value still Mid-West`, () => {
      const midwest = active(region).find((v) => v.label === MW.label);
      expect(midwest?.value).toBe(MW.value);
      expect(active(region).some((v) => v.label === MW.value), `no "${MW.value}" label`).toBe(false);
    });

    test(`UEP-2840-TC-003 ${label}: Mid-Atlantic, New England, Southern, Western, International and Other are unchanged`, () => {
      for (const v of UNCHANGED) {
        expect.soft(active(region).find((x) => x.value === v)?.label, v).toBe(v);
      }
    });

    test(`UEP-2840-TC-004 ${label} lists exactly the 12 values, alphabetical with Other last`, () => {
      expect(active(region).map((v) => v.label)).toEqual(ORDER);
      expect(region.restrictedPicklist, 'restricted').toBe(true);
    });

    test(`UEP-2840-TC-005 ${label}: the new values have no Areas under them`, () => {
      expect(area.controllerName).toBe(regionField);
      const all = region.picklistValues; // validFor indexes follow the controller's describe order
      for (const v of NEW_VALUES) {
        const idx = all.findIndex((x) => x.value === v);
        // A missing value would otherwise "have no Areas" and pass.
        expect.soft(idx, `${v} is a Region value`).toBeGreaterThanOrEqual(0);
        if (idx >= 0) expect.soft(dependentValues(area, idx), `${v} Areas`).toEqual([]);
      }
    });

    test(`UEP-2840-TC-006 ${label}: the Midwest Areas (e.g. Chicago, IL) still sit under the stored Mid-West value`, () => {
      const idx = region.picklistValues.findIndex((x) => x.value === MW.value);
      expect(idx, `${MW.value} is a Region value`).toBeGreaterThanOrEqual(0);
      expect(dependentValues(area, idx)).toContain(MW.area);
    });
  });
}

test.describe('UEP-2840 saving events and instances @api', () => {
  test('UEP-2840-TC-007 An event saves with a new Region and an empty Area', async () => {
    for (const region of NEW_VALUES) {
      const ev = await api.createEvent(`2840 ${region}`, { Region__c: region, Area__c: null });
      const saved = await api.sf.get<{ Region__c: string; Area__c: string | null }>('Summit_Events__c', ev.id, ['Region__c', 'Area__c']);
      expect.soft(saved, region).toMatchObject({ Region__c: region, Area__c: null });
    }
  });

  test('UEP-2840-TC-008 An event still saves with Mid-West and a Midwest Area (Chicago, IL)', async () => {
    const ev = await api.createEvent('2840 midwest', { Region__c: MW.value, Area__c: MW.area });
    const saved = await api.sf.get<{ Region__c: string; Area__c: string }>('Summit_Events__c', ev.id, ['Region__c', 'Area__c']);
    expect(saved).toMatchObject({ Region__c: MW.value, Area__c: MW.area });
  });

  test('UEP-2840-TC-009 An instance saves with a new Region Override and an empty Area Override', async () => {
    const ev = await api.createEvent('2840 instance override');
    const id = await api.createInstance(ev.id, `${PREFIX} 2840 override`, ev.date, { Region_Override__c: UEP2840.instanceOverrideValue, Area_Override__c: null });
    const saved = await api.sf.get<{ Region_Override__c: string }>('Summit_Events_Instance__c', id, ['Region_Override__c']);
    expect(saved.Region_Override__c).toBe(UEP2840.instanceOverrideValue);
  });
});

/** The Region filter on /engage/events (verified 2026-11-17): a button "Region: <choice>" opening a group of buttons. */
class RegionFilter {
  readonly toggle: Locator;
  readonly group: Locator;
  constructor(page: Page) {
    this.toggle = page.getByRole('button', { name: /^Region: / });
    this.group = page.getByRole('group', { name: 'Region' });
  }

  async open(): Promise<void> {
    if (!(await this.group.isVisible())) await this.toggle.click();
    await expect(this.group).toBeVisible();
  }

  async choose(label: string): Promise<void> {
    await this.open();
    await this.group.getByRole('button', { name: label, exact: true }).click();
  }
}

test.describe('UEP-2840 public events calendar Region filter @ui', () => {
  test('UEP-2840-TC-010 The Region filter shows the same 12 values in the same order, with Midwest', async ({ page }) => {
    await page.goto('events');
    const filter = new RegionFilter(page);
    await expect(filter.toggle).toHaveText(/Region: All/i, { timeout: 60_000 });
    await filter.open();
    const options = (await filter.group.getByRole('button').allInnerTexts()).map((t) => t.trim()).filter((t) => t !== 'All');
    expect(options).toEqual(ORDER);
  });

  test.describe('filtering', () => {
    let midwestTitle: string;
    let bostonTitle: string;
    let date: string;

    test.beforeAll(async () => {
      const stamp = Date.now();
      const mw = await api.createEvent('2840 cal midwest', { Region__c: MW.value, Area__c: MW.area });
      const bos = await api.createEvent('2840 cal boston', { Region__c: UEP2840.calendarRegion, Area__c: null });
      midwestTitle = `${PREFIX} 2840 Midwest ${stamp}`;
      bostonTitle = `${PREFIX} 2840 Boston ${stamp}`;
      date = mw.date;
      await api.createInstance(mw.id, midwestTitle, mw.date);
      await api.createInstance(bos.id, bostonTitle, bos.date);
    });

    test('UEP-2840-TC-011 Choosing Midwest lists Mid-West events and the filter reads "Region: Midwest" (not Mid-West)', async ({ page }) => {
      const list = new EventListPage(page);
      await page.goto('events');
      await expect(list.monthTitle).toHaveText(/^[A-Z][a-z]+ \d{4}$/, { timeout: 60_000 });
      await list.showMonthOf(date);
      const filter = new RegionFilter(page);
      await filter.choose(MW.label);
      await expect(list.card(midwestTitle), 'Mid-West event listed').toBeVisible({ timeout: 60_000 });
      await expect(list.card(bostonTitle), 'Boston event filtered out').toHaveCount(0);
      await expect(filter.toggle, 'selected region label').toHaveText(/Region: Midwest/);
    });

    test('UEP-2840-TC-012 Choosing a new value (Boston) lists events in that region', async ({ page }) => {
      const list = new EventListPage(page);
      await page.goto('events');
      await expect(list.monthTitle).toHaveText(/^[A-Z][a-z]+ \d{4}$/, { timeout: 60_000 });
      await list.showMonthOf(date);
      const filter = new RegionFilter(page);
      await filter.choose(UEP2840.calendarRegion);
      await expect(list.card(bostonTitle), 'Boston event listed').toBeVisible({ timeout: 60_000 });
      await expect(list.card(midwestTitle), 'Mid-West event filtered out').toHaveCount(0);
      await expect(filter.toggle).toHaveText(/Region: Boston/);
    });
  });
});
