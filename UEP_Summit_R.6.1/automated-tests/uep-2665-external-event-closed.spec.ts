/**
 * UEP-2665 — Event Closed banner for External events (UEP-2665_External_Event_Closed_Test_Cases.xlsx).
 *
 * Under test (PR #404): external events close on their dates and status like our own events, capacity is ignored,
 * and the list / calendar card, the details page and the public feed all agree:
 *  - SummitEventsController.getEventsAdvanced (cards on /engage/events and the home page calendar),
 *  - summitEventsEventDetails (events/detail: Closed badge + 'Registration for this date is closed.'),
 *  - SummitEventsFeed (root site /services/apexrest/summiteventsfeed: eventClosed / className / eventUrl).
 *
 * Data: throwaway QAR6A events, one per rule, with one date per case (test-data-2665.ts), dated relative to now in
 * America/New_York, so the suite does not drift the way fixed dates do. Deleted afterwards unless KEEP_TEST_DATA=1.
 * Pages are opened as the logged-out site visitor. Skips when the org has no External Event field.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { EventListPage } from '../../tests/uep-2614/event-list.page';
import { EventsPage } from '../../tests/uep-2730/event-format.page';
import { EXTERNAL_LINK, CASES, UI, type DateCase } from './test-data-2665';
import { ExternalEventsApi, type CreatedDate, type FeedItem } from './uep-2665-external.api';

let api: ExternalEventsApi;
let dates: CreatedDate[] = [];
const byKey = (key: string): CreatedDate => {
  const d = dates.find((x) => x.case.key === key);
  if (!d) throw new Error(`Date ${key} was not created`);
  return d;
};

test.beforeAll(async () => {
  test.setTimeout(180_000);
  api = await ExternalEventsApi.connect();
  const d = await api.sf.describe('Summit_Events__c');
  test.skip(!d.fields.some((f) => f.name === 'zBU_External_Event__c'), 'No External Event field in this org.');
  dates = await api.createAll();
});
test.afterAll(async () => {
  await api?.cleanup();
  await api?.dispose();
});

const CLOSED_CARD = 'summit-events-event-card_closed';

/** The card for a date on a month-paged list; reloads until it shows (the list can lag a new record). */
async function findCard(list: EventListPage, d: CreatedDate): Promise<Locator> {
  let card!: Locator;
  await expect(async () => {
    await list.goto();
    await list.showMonthOf(d.startDate);
    card = list.card(d.title);
    await expect(card).toBeVisible({ timeout: 30_000 });
  }).toPass({ timeout: 150_000 });
  return card;
}

/**
 * For a date that is not Active (or whose event is not): the card is either left off the list or shown Closed, never
 * open. Returns which, so the test can record it (the AC says "shows Closed"; the list leaves such dates out).
 */
async function inactiveCardState(list: EventListPage, d: CreatedDate, where: string): Promise<'absent' | 'closed'> {
  let state: 'absent' | 'closed' = 'absent';
  await expect(async () => {
    await list.goto();
    await list.showMonthOf(d.startDate);
    // The month has finished loading once any card (or the empty state) shows; the list has other events every month.
    await expect(list.cards.first()).toBeVisible({ timeout: 30_000 });
    const card = list.card(d.title);
    state = (await card.count()) ? 'closed' : 'absent';
    if (state === 'closed') await expectCardState(card, 'closed', where);
  }).toPass({ timeout: 120_000 });
  return state;
}

async function expectCardState(card: Locator, want: 'open' | 'closed', where: string): Promise<void> {
  if (want === 'closed') {
    await expect(card, `${where}: card grayed out`).toHaveClass(new RegExp(CLOSED_CARD));
    await expect(card.locator('.summit-events-closed-badge'), `${where}: Closed badge`).toHaveText(UI.closedBadge);
    await expect(card.getByRole('link'), `${where}: no link on a closed card`).toHaveCount(0);
  } else {
    await expect(card, `${where}: not grayed out`).not.toHaveClass(new RegExp(CLOSED_CARD));
    await expect(card.locator('.summit-events-closed-badge'), `${where}: no Closed badge`).toHaveCount(0);
    await expect(card.locator('a.summit-events-register-btn'), `${where}: link to the date`).toBeVisible();
  }
}

/** Details page for a date (events/detail?instanceId=…). */
async function openDetails(page: Page, d: CreatedDate): Promise<Locator> {
  await page.goto(`events/detail?instanceId=${d.instanceId}`);
  const main = page.getByRole('main');
  await expect(main.getByText(d.title).first()).toBeVisible({ timeout: 90_000 });
  return main;
}

async function feedFor(request: import('@playwright/test').APIRequestContext, eventId: string): Promise<FeedItem[]> {
  const res = await request.get(api.feedUrl(eventId));
  expect(res.status(), 'feed HTTP status').toBe(200);
  return (await res.json()) as FeedItem[];
}

const label = (c: DateCase) => `${c.key} ${c.ac}`;

// ---------------------------------------------------------------------------------------------
// Cards: /engage/events list and the home page calendar
// ---------------------------------------------------------------------------------------------
test.describe('UEP-2665 cards @guest', () => {
  test.describe.configure({ timeout: 360_000 });
  CASES.forEach((c, i) => {
    const id = `UEP-2665-TC-${String(i + 1).padStart(3, '0')}`;
    test(`${id} ${c.inFeed ? `Card is ${c.expect}` : 'Card is never shown open (left off or Closed)'} on the list and the calendar: ${label(c)}`, async ({ page }) => {
      const d = byKey(c.key);
      if (!c.inFeed) {
        // Not Active: never offered as open. Record whether the card is left out or shown Closed.
        const states = [
          await inactiveCardState(new EventsPage(page), d, 'events list'),
          await inactiveCardState(new EventListPage(page), d, 'home calendar'),
        ];
        test.info().annotations.push({ type: 'observation', description: `${c.key}: card ${states.join(' / ')} on list / calendar (AC wording: "shows Closed").` });
        return;
      }
      await expectCardState(await findCard(new EventsPage(page), d), c.expect, 'events list');
      await expectCardState(await findCard(new EventListPage(page), d), c.expect, 'home calendar');
    });
  });
});

// ---------------------------------------------------------------------------------------------
// Details page
// ---------------------------------------------------------------------------------------------
const DETAIL_CASES = CASES.filter((c) => c.event !== 'internal');
test.describe('UEP-2665 details page @guest', () => {
  test.describe.configure({ timeout: 180_000 });
  DETAIL_CASES.forEach((c, i) => {
    const id = `UEP-2665-TC-${String(CASES.length + i + 1).padStart(3, '0')}`;
    test(`${id} Details page is ${c.expect}: ${label(c)}`, async ({ page }) => {
      const main = await openDetails(page, byKey(c.key));
      const register = main.locator('a.se-details-register-btn');
      if (c.expect === 'closed') {
        await expect(main.locator('.se-details-closed-badge'), 'Closed badge').toHaveText(UI.closedBadge);
        await expect(main.locator('.se-details-closed-reason'), 'closed reason').toHaveText(UI.closedReason);
        await expect(register, 'no Register button').toHaveCount(0);
      } else {
        await expect(register, 'Register button').toBeVisible();
        await expect(register).toHaveAttribute('href', EXTERNAL_LINK);
        await expect(main.locator('.se-details-closed-badge'), 'no Closed badge').toHaveCount(0);
      }
    });
  });

  test(`UEP-2665-TC-${String(CASES.length + DETAIL_CASES.length + 1).padStart(3, '0')} An open external date opens its external registration link in a new tab`, async ({ page }) => {
    const main = await openDetails(page, byKey('A2'));
    const register = main.locator('a.se-details-register-btn');
    await expect(register).toHaveAttribute('target', '_blank');
    // The new tab requests the external link first (bu.edu may then redirect it elsewhere, which is not under test).
    const [tab, request] = await Promise.all([
      page.context().waitForEvent('page'),
      page.context().waitForEvent('request', { predicate: (r) => r.url() === EXTERNAL_LINK && r.isNavigationRequest(), timeout: 30_000 }),
      register.click(),
    ]);
    expect(request.frame().page(), 'the external link opened in the new tab').toBe(tab);
    expect(page.url(), 'the details page stays open').toContain('events/detail');
    await tab.close();
  });
});

// ---------------------------------------------------------------------------------------------
// Public feed
// ---------------------------------------------------------------------------------------------
test.describe('UEP-2665 public feed @api', () => {
  const base = CASES.length + DETAIL_CASES.length + 2;
  const eventsOf = () => [...new Set(dates.map((d) => d.eventId))];

  test(`UEP-2665-TC-${String(base).padStart(3, '0')} Feed shows the same open / closed state as the card for every external date`, async ({ request }) => {
    const wrong: string[] = [];
    for (const eventId of eventsOf()) {
      const items = await feedFor(request, eventId);
      for (const d of dates.filter((x) => x.eventId === eventId && x.case.event !== 'internal')) {
        const item = items.find((x) => x.ID === d.instanceId);
        if (!d.case.inFeed) {
          if (item) wrong.push(`${d.case.key}: listed in the feed (expected left out: not Active)`);
          continue;
        }
        if (!item) { wrong.push(`${d.case.key}: missing from the feed`); continue; }
        const closed = d.case.expect === 'closed';
        if (item.eventClosed !== closed) wrong.push(`${d.case.key}: eventClosed ${item.eventClosed}, expected ${closed}`);
        if (item.className !== (closed ? 'eventClosed' : 'eventOpened')) wrong.push(`${d.case.key}: className ${item.className}`);
        if (!closed && item.eventUrl !== EXTERNAL_LINK) wrong.push(`${d.case.key}: eventUrl ${item.eventUrl}, expected the external link`);
      }
    }
    expect(wrong).toEqual([]);
  });

  test(`UEP-2665-TC-${String(base + 1).padStart(3, '0')} Feed state for our own events is unchanged`, async ({ request }) => {
    const own = dates.filter((d) => d.case.event === 'internal');
    const items = await feedFor(request, own[0].eventId);
    for (const d of own) {
      const item = items.find((x) => x.ID === d.instanceId);
      expect(item, `${d.case.key} in the feed`).toBeTruthy();
      expect(item!.eventClosed, `${d.case.key} eventClosed`).toBe(d.case.expect === 'closed');
    }
  });
});
