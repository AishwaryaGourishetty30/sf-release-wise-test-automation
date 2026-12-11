/**
 * UEP-2808 (Part B of UEP-2396) — block fee changes on a registration that is already paid.
 * Automates test cases from UEP-2808_UEP-2396_Paid_Fee_Lock_Test_Cases.xlsx.
 *
 * Under test: once a registration has a Received payment, SummitEventsRegistrationService.rebuildEventFees /
 * saveDonation and SummitEventsTicketService.saveTicketSelections leave its fee rows intact. A save that charges the
 * same goes through; one that would change the charge is refused with PAID_FEES_LOCKED_MESSAGE.
 *
 * How a registrant reaches a paid registration's fee steps: the wizard only resumes a paid registration at
 * Confirmation, so the realistic path is a second tab of the same registration left open on an earlier step while
 * the first tab pays. The suite opens that second tab (same cookie, copied progress, refresh), pays in the first,
 * then changes fees in the second.
 *
 * Event: the org's ticketed checkout instance (fixtures.dtsInstanceId; Digital Transformation Summit in UEPTest),
 * Stripe test mode, logged-out site user.
 * Records the tests create are deleted afterwards unless KEEP_TEST_DATA=1.
 *
 * Not automated (manual in the sheet): TC-009 multi-level landing, TC-010 staff edit in Salesforce, TC-011 non-Received
 * payment status, TC-012 Apex test.
 */
import { expect, test, type Page } from '@playwright/test';
import { DtsCheckout, amountOf, tickets } from './checkout.page';
import { DONATION, FeePaymentApi, linkedTotals, newEmail, type Fee, type Payment, type Registration } from './fee-payment.api';
import { skipUnlessFixtures } from './org';
import { UEP2396 } from './test-data';

skipUnlessFixtures('dtsInstanceId', 'dtsTickets');

let api: FeePaymentApi;
test.beforeAll(async () => { api = await FeePaymentApi.connect(); });
test.afterAll(async () => {
  await api?.cleanup();
  await api?.dispose();
});

async function hostFor(email: string): Promise<Registration> {
  let regs: Registration[] = [];
  await expect.poll(async () => {
    regs = await api.hostRegistrations(email);
    return regs.length;
  }, { timeout: 60_000, message: `registration for ${email}` }).toBe(1);
  return regs[0];
}

async function paymentFor(regId: string): Promise<Payment> {
  let payments: Payment[] = [];
  await expect.poll(async () => {
    payments = await api.payments([regId]);
    return payments.length;
  }, { timeout: 90_000, message: 'Summit Events Payment' }).toBe(1);
  return payments[0];
}

/** What a fee row charges, plus its Id: a rebuilt row gets a new Id even when it charges the same. */
const snapshot = (fees: readonly Fee[]) => fees
  .map((f) => ({ id: f.Id, type: f.Event_Fee_Type__c, amount: f.Event_Fee__c, allocation: f.Event_Fee_Allocation__c, payment: f.Summit_Events_Payment__c }))
  .sort((a, b) => a.id.localeCompare(b.id));

const amounts = (p: Payment) => ({ amount: p.Payment_Amount__c, fee: p.zBU_Fee_Amount__c, donation: p.zBU_Donation_Amount__c });

// ---------------------------------------------------------------------------------------------
// Paid registration: a second tab tries to change the fees
// ---------------------------------------------------------------------------------------------
test.describe.serial('UEP-2808 paid registration @guest', () => {
  test.describe.configure({ timeout: 300_000 });

  const ticket = () => tickets().t3;
  const donation = UEP2396.donation;
  let page: Page;
  let stale: DtsCheckout;
  let reg: Registration;
  let paid: Payment;
  let paidFees: ReturnType<typeof snapshot>;

  async function expectNothingChanged(): Promise<void> {
    expect(snapshot(await api.fees([reg.Id])), 'fee rows (same Ids, amounts, links)').toEqual(paidFees);
    const payments = await api.payments([reg.Id]);
    expect(payments, 'payments on the registration').toHaveLength(1);
    expect(amounts(payments[0]), 'Payment_Amount__c / zBU_Fee_Amount__c / zBU_Donation_Amount__c').toEqual(amounts(paid));
  }

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000);
    const context = await browser.newContext({ baseURL: test.info().project.use.baseURL });
    page = await context.newPage();
    const email = newEmail('lock');
    api.track(email);
    const first = new DtsCheckout(page);
    await first.goToReview(email, { ticket: ticket(), donation });
    stale = await first.openSecondTab();
    await first.pay();

    reg = await hostFor(email);
    paid = await paymentFor(reg.Id);
    paidFees = snapshot(await api.fees([reg.Id]));
    expect(paidFees.filter((f) => f.payment === paid.Id), 'linked fee rows after payment').toHaveLength(2);
  });

  test.afterAll(async () => { await page?.context().close(); });

  test('UEP-2808-TC-001 Changing the donation on a paid registration shows the plain-language message', async () => {
    await stale.backTo(stale.donationStep);
    await stale.chooseDonation(UEP2396.changedDonation);
    await stale.nextButton.click();
    await expect(stale.lockedMessage).toBeVisible({ timeout: 60_000 });
    await expect(stale.donationStep, 'stays on the Donation step').toBeVisible();
  });

  test('UEP-2808-TC-002 The refused donation change leaves the fees and the payment amounts unchanged', async () => {
    await expectNothingChanged();
    const donationRows = (await api.fees([reg.Id])).filter((f) => f.Event_Fee_Type__c === DONATION);
    expect(donationRows.map((f) => f.Event_Fee__c), 'donation fee').toEqual([amountOf(donation)]);
  });

  test('UEP-2808-TC-003 Changing the tickets on a paid registration is refused and nothing changes', async () => {
    await stale.backTo(stale.ticketsStep);
    await stale.setTicket(tickets().t2);
    await stale.nextButton.click();
    await expect(stale.lockedMessage).toBeVisible({ timeout: 60_000 });
    await expect(stale.ticketsStep, 'stays on the Tickets step').toBeVisible();
    await expectNothingChanged();
  });

  test('UEP-2808-TC-004 Saving the same tickets and donation again on a paid registration goes through unchanged', async () => {
    await stale.setTicket(ticket());
    await stale.advanceTo(stale.donationStep);
    await expect(stale.lockedMessage).toBeHidden();
    await stale.chooseDonation(donation);
    await stale.nextButton.click();
    await expect(stale.donationStep, 'moves past the Donation step').toBeHidden({ timeout: 60_000 });
    await expect(stale.lockedMessage).toBeHidden();
    await expectNothingChanged();
  });

  test('UEP-2808-TC-005 Correcting the registrant name on a paid registration saves without rebuilding the fees', async () => {
    await stale.backTo(stale.firstName);
    await stale.firstName.fill(UEP2396.editedFirstName);
    await stale.advanceTo(stale.page.getByRole('heading', { level: 2, name: 'Guest Registration' }));
    await expect(stale.lockedMessage).toBeHidden();
    await expect.poll(async () => (await api.registration(reg.Id)).Registrant_First_Name__c, { timeout: 30_000 }).toBe(UEP2396.editedFirstName);
    await expectNothingChanged();
  });
});

// ---------------------------------------------------------------------------------------------
// Regression: an unpaid registration still rebuilds its fees
// ---------------------------------------------------------------------------------------------
test.describe.serial('UEP-2808 unpaid registration (regression) @guest', () => {
  test.describe.configure({ timeout: 300_000 });

  let page: Page;
  let checkout: DtsCheckout;
  let reg: Registration;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000);
    const context = await browser.newContext({ baseURL: test.info().project.use.baseURL });
    page = await context.newPage();
    const email = newEmail('unpaid');
    api.track(email);
    checkout = new DtsCheckout(page);
    await checkout.goToReview(email, { ticket: tickets().t3, donation: UEP2396.donation });
    reg = await hostFor(email);
  });

  test.afterAll(async () => { await page?.context().close(); });

  test('UEP-2808-TC-006 Before payment, changing the donation replaces the donation fee', async () => {
    await checkout.backTo(checkout.donationStep);
    await checkout.chooseDonation(UEP2396.unpaidDonation);
    await checkout.advanceTo(checkout.billingStep);
    await expect(checkout.lockedMessage).toBeHidden();
    await expect.poll(async () => (await api.fees([reg.Id])).filter((f) => f.Event_Fee_Type__c === DONATION).map((f) => f.Event_Fee__c),
      { timeout: 30_000, message: 'donation fee rows' }).toEqual([amountOf(UEP2396.unpaidDonation)]);
  });

  test('UEP-2808-TC-007 Before payment, changing the tickets replaces the ticket fee', async () => {
    await checkout.backTo(checkout.ticketsStep);
    await checkout.setTicket(tickets().t2);
    await checkout.advanceTo(checkout.donationStep);
    await expect(checkout.lockedMessage).toBeHidden();
    await expect.poll(async () => (await api.fees([reg.Id])).filter((f) => f.Event_Fee_Type__c === UEP2396.eventFeeType).map((f) => f.Event_Fee__c),
      { timeout: 30_000, message: 'ticket fee rows' }).toEqual([tickets().t2.price]);
  });

  test('UEP-2808-TC-008 After the changes the registrant pays the new total and the new fees are linked', async () => {
    const donation = amountOf(UEP2396.unpaidDonation);
    const price = tickets().t2.price;
    await checkout.chooseDonation(UEP2396.unpaidDonation);
    await checkout.advanceTo(checkout.billingStep);
    const charged = await checkout.payFromBilling();
    expect(charged, 'Pay button amount').toBe(price + donation);

    const payment = await paymentFor(reg.Id);
    expect(payment.Payment_Amount__c).toBe(price + donation);
    const linked = await api.feesLinkedTo(payment.Id);
    const t = linkedTotals(linked);
    expect(t).toEqual({ all: price + donation, donation, other: price });
  });
});
