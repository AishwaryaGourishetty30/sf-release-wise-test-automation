/**
 * UEP-1579 — Event Registration Number on the confirmation page (UEP-1579_Confirmation_Registration_Number_Test_Cases.xlsx).
 *
 * Under test (Joe 2026-10-10, PR #403): after a successful registration the confirmation page shows
 * "Event Registration Number: EVR-######", the registration record's own Name, for free and paid events. On a
 * multi-level event each date shows its own number under it, and guests are grouped by guest with their own number
 * for each date. The numbers must match the registration records in Salesforce.
 *
 * Registrations are made on the public Engage site as the logged-out guest:
 *  - multi-level: Joe's free test event FY27 | Winter Alumni Receptions (UEPTest only; the tests skip elsewhere),
 *  - single date, free: the R.6.0 fixture freeEventInstanceId (free QA fixture event),
 *  - single date, paid: the R.6.0 checkout fixture dtsInstanceId (Stripe test card).
 * Registrations the suite creates are deleted afterwards unless KEEP_TEST_DATA=1.
 */
import { expect, test } from '@playwright/test';
import { DtsCheckout, tickets } from '../../UEP_Summit_R.6.0/automated-tests/checkout.page';
import { fixture, skipUnlessFixtures } from '../../UEP_Summit_R.6.0/automated-tests/org';
import { ORG } from '../../common/orgs';
import { assertSfId } from '../../common/salesforce-api';
import { FreeRegistration } from '../../common/pages/free-registration.page';
import { Confirmation1579, numberText } from './uep1579-confirmation.page';
import { Uep1579Api, newEmail, type Reg1579 } from './uep1579.api';
import { UEP1579, WINTER, WINTER_DATES } from './test-data-1579';

/** Registration path of the Winter event in the run's org; set once the event is found by name. */
let ML_PATH = '';

let api: Uep1579Api;
test.beforeAll(async () => { api = await Uep1579Api.connect(); });
test.afterAll(async () => {
  await api?.cleanup();
  await api?.dispose();
});

async function hostsFor(email: string, count: number): Promise<Reg1579[]> {
  let regs: Reg1579[] = [];
  await expect.poll(async () => {
    regs = await api.hosts(email);
    return regs.length;
  }, { timeout: 60_000, message: `registrations for ${email}` }).toBe(count);
  return regs;
}

const title = (r: Reg1579) => r.Event_Instance__r?.Instance_Title__c ?? '';

/** Each host date: its own block holds the date title, the date and exactly its own number, under the title. */
async function expectHostDates(page: Confirmation1579, hosts: readonly Reg1579[]): Promise<void> {
  for (const h of hosts) {
    const block = page.blockWith(title(h), numberText(h.Name));
    await expect(block, `${title(h)} block`).toBeVisible();
    expect(await page.numbersIn(block), `numbers in the ${title(h)} block`).toEqual([h.Name]);
    const date = WINTER_DATES[title(h)];
    if (date) await expect(block, `${title(h)} date`).toContainText(date);
    expect(await page.numberIsBelowTitle(block, title(h), h.Name), `${h.Name} shows under "${title(h)}"`).toBe(true);
  }
}

// ---------------------------------------------------------------------------------------------
// Multi-level event (Joe's Winter Alumni Receptions test event)
// ---------------------------------------------------------------------------------------------
test.describe('UEP-1579 multi-level confirmation @guest', () => {
  test.describe.configure({ timeout: 300_000 });
  test.beforeAll(async () => {
    const name = UEP1579.multiLevel.recordName.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const [ev] = await api.sf.query<{ Id: string }>(`SELECT Id FROM Summit_Events__c WHERE Name = '${name}' ORDER BY CreatedDate LIMIT 1`);
    test.skip(!ev, `"${UEP1579.multiLevel.recordName}" (Joe's multi-level test event) is not in ${ORG.label}.`);
    ML_PATH = `events/multi-level-event-registration?eventId=${assertSfId(ev.Id)}`;
  });

  test('UEP-1579-TC-001 A one-date registration shows its Event Registration Number under the date', async ({ page }) => {
    const email = newEmail('single');
    api.track(email);
    const conf = new Confirmation1579(page);
    await conf.registerMultiLevelFree(ML_PATH, [WINTER.opening], email, []);

    const [host] = await hostsFor(email, 1);
    expect(host.Name).toMatch(UEP1579.numberPattern);
    expect(await conf.numbers(), 'numbers on the page').toEqual([host.Name]);
    await expectHostDates(conf, [host]);
    await expect(conf.main.getByRole('heading', { name: 'Guests' }), 'no Guests section without guests').toHaveCount(0);
  });

  test('UEP-1579-TC-002 Three dates with two guests: each date and each guest shows its own number, matching Salesforce', async ({ page }) => {
    const email = newEmail('multi');
    api.track(email);
    const conf = new Confirmation1579(page);
    const levels = [WINTER.opening, WINTER.networking, WINTER.closing];
    await conf.registerMultiLevelFree(ML_PATH, levels, email, UEP1579.guests);

    const hosts = await hostsFor(email, 3);
    const guests = await api.guests(hosts.map((h) => h.Id));
    expect(guests, 'guest registrations (2 guests x 3 dates)').toHaveLength(6);
    const all = [...hosts, ...guests];
    for (const r of all) expect(r.Name, `${r.Registrant_First_Name__c} ${title(r)}`).toMatch(UEP1579.numberPattern);

    // Every number on the page is one of this registration's records, each shown once.
    const shown = await conf.numbers();
    expect([...shown].sort(), 'numbers on the page = the 9 registration records').toEqual(all.map((r) => r.Name).sort());

    // Registered Events: the registrant's dates, each with its own number under it.
    await expectHostDates(conf, hosts);

    // Guests: one block per guest holding only that guest's numbers, one per date, next to that date.
    for (const g of UEP1579.guests) {
      const own = guests.filter((r) => r.Registrant_First_Name__c === g.first);
      expect(own.map(title).sort(), `${g.first}'s dates`).toEqual(hosts.map(title).sort());
      const guestBlock = conf.blockWith(`${g.first} ${g.last}`, ...own.map((r) => r.Name));
      await expect(guestBlock, `${g.first} ${g.last} block`).toBeVisible();
      expect((await conf.numbersIn(guestBlock)).sort(), `${g.first}'s numbers`).toEqual(own.map((r) => r.Name).sort());
      for (const r of own) {
        // A guest row holds the number and then the date title (host dates show the number under the title).
        const dateBlock = conf.blockWith(numberText(r.Name), title(r));
        expect(await conf.numbersIn(dateBlock), `${g.first} ${title(r)}: one number`).toEqual([r.Name]);
        test.info().annotations.push({ type: 'layout', description: `${g.first} ${title(r)}: ${r.Name}` });
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Single-date events (R.6.0 fixtures)
// ---------------------------------------------------------------------------------------------
test('UEP-1579-TC-003 A free single-date registration shows its Event Registration Number @guest', async ({ page }) => {
  skipUnlessFixtures('freeEventInstanceId');
  test.setTimeout(300_000);
  const email = newEmail('free');
  api.track(email);
  await new FreeRegistration(page, `events/register?instanceId=${fixture('freeEventInstanceId')}`).register(email, [], []);
  const conf = new Confirmation1579(page);
  await conf.waitForNumbers();

  const [host] = await hostsFor(email, 1);
  expect(host.Name).toMatch(UEP1579.numberPattern);
  expect(await conf.numbers(), 'numbers on the page').toEqual([host.Name]);
  await expect(conf.blockWith(numberText(host.Name)), 'number block').toBeVisible();
});

test('UEP-1579-TC-004 A paid registration shows its Event Registration Number, not a Stripe number @guest', async ({ page }) => {
  skipUnlessFixtures('dtsInstanceId', 'dtsTickets');
  test.setTimeout(300_000);
  const email = newEmail('paid');
  api.track(email);
  const checkout = new DtsCheckout(page);
  await checkout.goToReview(email, { ticket: tickets().t3 });
  await checkout.pay();
  const conf = new Confirmation1579(page);
  await conf.waitForNumbers();

  const [host] = await hostsFor(email, 1);
  expect(await conf.numbers(), 'numbers on the page').toEqual([host.Name]);
  const text = await conf.text();
  expect(text, 'no Stripe payment id on the page').not.toMatch(/\bpi_[A-Za-z0-9]+/);
  expect(text, 'no Salesforce record id on the page').not.toContain(host.Id.slice(0, 15));
});
