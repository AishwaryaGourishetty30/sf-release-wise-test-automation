/**
 * UEP-2115 — Donation records show their event, and only paid gifts reach Advancement (UEP-2115_Donation_Event_Export4_Test_Cases.xlsx).
 *
 * Under test:
 *  - SummitEventsRegistrationService.saveDonation sets Summit_Events_Fee__c.Summit_Events__c (the Event) on the Optional
 *    Donation line, also when the gift is changed before paying (AC 1, 2);
 *  - the one-time back-fill: no donation line is left without its event (AC 3, 4);
 *  - BBEC Export 4 - Event Donations leaves out gifts on Started registrations and still shows paid gifts in full
 *    (AC 5, 6, 7, 8).
 *
 * Gifts are made on the public Engage site as the logged-out guest, on the org's ticketed checkout fixture
 * (dtsInstanceId: Digital Transformation Summit in UEPTest, donation step on, Stripe test mode). Export 4 is saved
 * with "modified YESTERDAY" filters, so to see a gift made today the suite runs it with those three filters widened
 * and one filter on the test registration; filters 1 and 5 and the logic stay as saved, and nothing is saved back.
 * Registrations the suite creates are deleted afterwards unless KEEP_TEST_DATA=1. Skips when the org does not have
 * the Event lookup on the fee or the Export 4 report.
 *
 * Manual in the sheet: changing the fund before paying (the fixture event has one fund), the clean-up in each org
 * the release goes to, and checking a day's Export 4 file against Stripe after the release.
 */
import { expect, test } from '@playwright/test';
import { DtsCheckout, amountOf, registerPath, tickets, type DonationAmount } from '../../UEP_Summit_R.6.0/automated-tests/checkout.page';
import { skipUnlessFixtures } from '../../UEP_Summit_R.6.0/automated-tests/org';
import {
  DonationApi, export4AllDates, export4ForRegistration, isBlank, newEmail, withoutStatusFilter,
  type DonationFee, type Registration, type ReportMetadata,
} from './donation.api';
import { UEP2115 } from './test-data';

const E4 = UEP2115.export4;
const C = E4.columns;
const MISSING = UEP2115.missingEventReport;

let api: DonationApi;
let export4Id: string;
let export4Saved: ReportMetadata;

test.beforeAll(async () => {
  api = await DonationApi.connect();
  const hasEvent = await api.hasField('Summit_Events_Fee__c', UEP2115.eventField);
  const id = await api.reportId(E4.developerName);
  test.skip(!hasEvent || !id,
    `UEP-2115 is not deployed in this org (${!hasEvent ? `no Summit_Events_Fee__c.${UEP2115.eventField}` : `no report ${E4.developerName}`}).`);
  export4Id = id!;
  export4Saved = await api.reportMetadata(export4Id);
});
test.afterAll(async () => {
  await api?.cleanup();
  await api?.dispose();
});

/** The registration the site creates for this email (written on the first step). */
async function registrationFor(email: string): Promise<Registration> {
  let regs: Registration[] = [];
  await expect.poll(async () => {
    regs = await api.registrationsFor(email);
    return regs.length;
  }, { timeout: 60_000, message: `registration for ${email}` }).toBe(1);
  return regs[0];
}

/** Waits until the registration has exactly one donation line of the given amount, and returns it. */
async function donationLine(regId: string, gift: DonationAmount): Promise<DonationFee> {
  let rows: DonationFee[] = [];
  await expect.poll(async () => {
    rows = await api.donations(regId);
    return rows.map((r) => r.Event_Fee__c);
  }, { timeout: 60_000, message: 'Optional Donation lines on the registration' }).toEqual([amountOf(gift)]);
  return rows[0];
}

/** Registers on the fixture event up to the Billing (payment) step with one ticket and the given gift. Does not pay. */
async function startRegistration(checkout: DtsCheckout, email: string, gift: DonationAmount): Promise<void> {
  await checkout.page.goto(registerPath());
  await checkout.fillYourInformation(email);
  await checkout.nextButton.click();
  await expect(checkout.page.getByRole('heading', { level: 2, name: 'Guest Registration' })).toBeVisible({ timeout: 60_000 });
  await checkout.advanceTo(checkout.page.getByRole('heading', { name: 'Select Your Sessions' }));
  await checkout.advanceTo(checkout.ticketsStep);
  await checkout.setTicket(tickets().t3);
  await checkout.advanceTo(checkout.donationStep);
  await checkout.chooseDonation(gift);
  await checkout.advanceTo(checkout.billingStep);
}

// ---------------------------------------------------------------------------------------------
// AC 1, 2, 7 — abandoned gift: the line shows the event, Export 4 leaves it out
// ---------------------------------------------------------------------------------------------
test.describe.serial('UEP-2115 abandoned gift @guest', () => {
  test.describe.configure({ timeout: 300_000 });
  skipUnlessFixtures('dtsInstanceId', 'dtsTickets');

  let checkout: DtsCheckout;
  let reg: Registration;

  test('UEP-2115-TC-001 A gift made during registration shows the event on its donation line', async ({ browser, baseURL }) => {
    // Own page (outlives this test) so the same registration carries on in TC-002.
    checkout = new DtsCheckout(await (await browser.newContext({ baseURL })).newPage());
    const email = newEmail('abandoned');
    api.track(email);
    await startRegistration(checkout, email, UEP2115.abandonedGift as DonationAmount);

    reg = await registrationFor(email);
    const line = await donationLine(reg.Id, UEP2115.abandonedGift as DonationAmount);
    expect(line.Summit_Events__c, `donation line ${line.Name}: Event`).toBe(reg.Event__c);
    expect(line.Event_Fee_Allocation__c, `donation line ${line.Name}: fund`).toBeTruthy();
    expect((await api.registration(reg.Id)).Status__c, 'left at the payment step').toBe(UEP2115.startedStatus);

    // Regression: the ticket line keeps its event too (rebuildEventFees).
    for (const f of await api.fees(reg.Id)) expect.soft(f.Summit_Events__c, `${f.Event_Fee_Type__c} line ${f.Name}: Event`).toBe(reg.Event__c);
  });

  test('UEP-2115-TC-002 Changing the gift amount before paying keeps the event on the new donation line', async () => {
    test.skip(!reg, 'Needs the registration from TC-001');
    await checkout.backTo(checkout.donationStep);
    await checkout.chooseDonation(UEP2115.changedGift as DonationAmount);
    await checkout.advanceTo(checkout.billingStep);

    const line = await donationLine(reg.Id, UEP2115.changedGift as DonationAmount);
    expect(line.Summit_Events__c, `new donation line ${line.Name}: Event`).toBe(reg.Event__c);
    expect((await api.registration(reg.Id)).Status__c).toBe(UEP2115.startedStatus);
    await checkout.page.context().close();
  });

  test('UEP-2115-TC-003 Export 4 leaves out the gift of a registration still in Started', async () => {
    test.skip(!reg, 'Needs the registration from TC-001');
    const forReg = export4ForRegistration(export4Saved, reg.Id);
    const run = await api.runReport(export4Id, forReg);
    expect(run.rows, `Export 4 rows for ${reg.Name} (Started)`).toHaveLength(0);

    // Control: the same run without the status filter finds the gift, so it is the status that leaves it out.
    const control = await api.runReport(export4Id, withoutStatusFilter(forReg));
    expect(control.rows.map((r) => r[C.registration]?.label), 'control run without filter 5').toEqual([reg.Name]);
    expect(control.rows[0][C.status]?.label).toBe(UEP2115.startedStatus);
  });
});

// ---------------------------------------------------------------------------------------------
// AC 1, 6, 8 — paid gift: on Export 4 with its event and payment
// ---------------------------------------------------------------------------------------------
test.describe.serial('UEP-2115 paid gift @guest', () => {
  test.describe.configure({ timeout: 300_000 });
  skipUnlessFixtures('dtsInstanceId', 'dtsTickets');

  const gift = UEP2115.paidGift as DonationAmount;
  let reg: Registration;
  let line: DonationFee;

  test('UEP-2115-TC-004 A paid gift shows the event on its donation line and the registration leaves Started', async ({ page }) => {
    const email = newEmail('paid');
    api.track(email);
    const checkout = new DtsCheckout(page);
    await checkout.goToReview(email, { ticket: tickets().t3, donation: gift });
    await checkout.pay();

    reg = await registrationFor(email);
    await expect.poll(async () => (await api.registration(reg.Id)).Status__c, { timeout: 90_000, message: 'registration status' })
      .not.toBe(UEP2115.startedStatus);
    await expect.poll(async () => (await api.donations(reg.Id))[0]?.Summit_Events_Payment__c ?? null,
      { timeout: 90_000, message: 'donation line linked to its payment' }).not.toBeNull();
    line = await donationLine(reg.Id, gift);
    expect(line.Summit_Events__c, `donation line ${line.Name}: Event`).toBe(reg.Event__c);
  });

  test('UEP-2115-TC-005 Export 4 shows the paid gift with amount, fund, payment, registrant and event', async () => {
    test.skip(!line, 'Needs the paid gift from TC-004');
    reg = await api.registration(reg.Id);
    const [payment] = await api.payments(reg.Id);
    expect(payment, 'payment record').toBeTruthy();

    const run = await api.runReport(export4Id, export4ForRegistration(export4Saved, reg.Id));
    expect(run.rows, `Export 4 rows for ${reg.Name}`).toHaveLength(1);
    const row = run.rows[0];
    const cell = (c: string) => row[c]?.label ?? '';

    expect.soft(Number(row[C.amount]?.value && (row[C.amount].value as { amount?: number }).amount), 'amount').toBe(amountOf(gift));
    expect.soft(cell(C.fund), 'fund').toBe(line.Event_Fee_Allocation__r?.Name);
    expect.soft(cell(C.payment), 'payment').toBe(payment.Name);
    expect.soft(cell(C.paymentStatus), 'payment status').toBe(payment.Payment_Status__c);
    expect.soft(cell(C.transactionId), 'transaction id').toBe(payment.Transaction_ID__c);
    expect.soft(cell(C.registration), 'registration').toBe(reg.Name);
    expect.soft(cell(C.status), 'registration status').toBe(reg.Status__c);
    expect.soft(cell(C.firstName), 'registrant first name').toBe(reg.Registrant_First_Name__c);
    expect.soft(cell(C.lastName), 'registrant last name').toBe(reg.Registrant_Last_Name__c);
    expect.soft(String(row[C.eventId]?.value ?? '').slice(0, 15), 'event id').toBe(reg.Event__c.slice(0, 15));
    expect.soft(isBlank(cell(C.eventName)), `event name "${cell(C.eventName)}"`).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------
// AC 3, 4, 5, 6 — report set-up and the data already in the org
// ---------------------------------------------------------------------------------------------
test.describe('UEP-2115 reports and existing data @api', () => {
  test('UEP-2115-TC-006 Export 4 filters out Started registrations, ANDed with the other filters', async () => {
    const filters = export4Saved.reportFilters;
    const at = filters.findIndex((f) => f.column === E4.statusFilter.column);
    expect(at, `filter on ${E4.statusFilter.column}`).toBeGreaterThanOrEqual(0);
    expect(filters[at].operator, 'status filter operator').toBe(E4.statusFilter.operator);
    expect(filters[at].value, 'status filter value').toBe(E4.statusFilter.value);
    expect(at + 1, 'status filter is filter 5').toBe(5);
    expect(filters[0], 'filter 1').toMatchObject(E4.typeFilter);

    const logic = (export4Saved.reportBooleanFilter ?? '').replace(/\s+/g, ' ').trim();
    expect(E4.booleanFilters, `boolean filter "${logic}"`).toContain(logic);
    expect(await api.reportFolder(export4Id), 'folder').toBe(UEP2115.folder);
  });

  test('UEP-2115-TC-007 Export 4 has no Started gift and every gift on a finished registration (all dates)', async () => {
    const run = await api.runReport(export4Id, export4AllDates(export4Saved));
    expect(run.allData, 'report returned every row (under the 2,000-row limit)').toBe(true);
    const started = run.rows.filter((r) => r[C.status]?.label === UEP2115.startedStatus).map((r) => r[C.registration]?.label);
    expect(started, 'Export 4 rows on Started registrations').toEqual([]);

    const expected = await api.sf.count(
      `SELECT COUNT() FROM Summit_Events_Fee__c WHERE Event_Fee_Type__c = '${UEP2115.donationFeeType}' `
      + `AND Event_Registration__r.Status__c != '${UEP2115.startedStatus}'`,
    );
    expect(run.rows.length, 'Export 4 rows (all dates) = donation lines on registrations not Started').toBe(expected);
  });

  test('UEP-2115-TC-008 Export 4 still has the amount, fund, payment, registrant and event columns', async () => {
    expect(export4Saved.detailColumns).toEqual(expect.arrayContaining(Object.values(C)));
  });

  test('UEP-2115-TC-009 No donation line has a blank event, and each shows its registration\'s event', async () => {
    const blank = await api.sf.count(
      `SELECT COUNT() FROM Summit_Events_Fee__c WHERE Event_Fee_Type__c = '${UEP2115.donationFeeType}' AND Summit_Events__c = null`,
    );
    expect(blank, 'donation lines with a blank event').toBe(0);

    const lines = await api.sf.query<{ Name: string; Summit_Events__c: string | null; Event_Registration__r: { Event__c: string } | null }>(
      `SELECT Name, Summit_Events__c, Event_Registration__r.Event__c FROM Summit_Events_Fee__c WHERE Event_Fee_Type__c = '${UEP2115.donationFeeType}'`,
    );
    expect(lines.length, 'donation lines in the org').toBeGreaterThan(0);
    const wrong = lines.filter((l) => l.Summit_Events__c !== l.Event_Registration__r?.Event__c).map((l) => l.Name);
    expect(wrong, `donation lines whose event differs from the registration's (${lines.length} checked)`).toEqual([]);
  });

  test('UEP-2115-TC-010 "Donation Missing Event Name" shows no donation without an event name', async () => {
    const id = await api.reportId(MISSING.developerName);
    test.skip(!id, `Report "${MISSING.label}" is not in this org.`);
    const run = await api.runReport(id!);
    const missing = run.rows.filter((r) => isBlank(r[MISSING.eventColumn]?.label) || isBlank(r[MISSING.eventNameColumn]?.label));
    expect(missing.map((r) => r['Summit_Events_Fee__c.Id']?.label), 'rows with a blank event').toEqual([]);
    // The report is filtered to the two registrations Thap flagged (EVR-001627, EVR-001634), so it still lists their
    // fee lines (now with the event). AC 4's "returns 0 rows" is read as "0 rows with a blank event": see the sheet.
    test.info().annotations.push({ type: 'note', description: `${run.rows.length} row(s), all with an event name.` });
  });
});
