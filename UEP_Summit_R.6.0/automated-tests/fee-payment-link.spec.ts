/**
 * UEP-2807 (Part A of UEP-2396) — link fees to the payment when it is recorded; Fees related list on the Payment layout.
 * Automates test cases from UEP-2807_UEP-2396_Fee_Payment_Link_Test_Cases.xlsx.
 *
 * Under test: SummitEventsPaymentService.recordStripePayment sets Summit_Events_Fee__c.Summit_Events_Payment__c on every
 * fee of the registration with Event_Fee__c > 0 (guest fees moved to guest registrations keep the host's payment).
 *
 * Checkouts run on the public Engage site as the logged-out site user with Stripe test cards, on the TEST_ORG org's
 * fixtures (test-data.ts); a test whose fixture the org lacks skips:
 *  - dtsInstanceId (Digital Transformation Summit in UEPTest: ticketed, donation) for the single-registration cases,
 *  - multiLevelEventId (UEP-1566 QA multi-level event) for the cart (one Stripe payment, one Payment per level),
 *  - freeEventInstanceId (UEP-210 QA free event) for the zero-fee case,
 *  - uep2396DeployedAt for the "since the deployment" data checks.
 * Records the tests create are deleted afterwards unless KEEP_TEST_DATA=1.
 *
 * Not automated (manual in the sheet): TC-014 Cash App Pay, TC-015 link failure keeps the payment, TC-016 Apex tests,
 * TC-017 field access per profile, TC-018 staff-entered payment.
 */
import { expect, test } from '@playwright/test';
import { DtsCheckout, amountOf, tickets } from './checkout.page';
import { FeePaymentApi, linkedTotals, newEmail, type Fee, type Payment, type Registration } from './fee-payment.api';
import { LIGHTNING_SKIP, fixture, openLightning, skipUnlessFixtures } from './org';
import { UEP2396 } from './test-data';
import { MultiLevelRegistration } from '../../tests/uep-1566/multilevel-registration.page';
import { LEVELS, money, partyTotal } from '../../tests/uep-1566/multilevel.data';
import { FreeRegistration } from '../../tests/uep-210/cancellation.page';

/** When UEP-2396 reached the org (UEPTest: first linked payment EvtPay-0485 at 2026-11-06 11:31 UTC). */
const deployedAt = (): string => {
  const at = fixture('uep2396DeployedAt');
  if (Number.isNaN(Date.parse(at)) || !/Z$/.test(at)) throw new Error(`uep2396DeployedAt must be a UTC ISO time, got "${at}"`);
  return at;
};

let api: FeePaymentApi;
test.beforeAll(async () => { api = await FeePaymentApi.connect(); });
test.afterAll(async () => {
  await api?.cleanup();
  await api?.dispose();
});

/** The site writes the payment asynchronously after the confirmation renders. */
async function paymentsFor(regIds: string[], count: number): Promise<Payment[]> {
  let payments: Payment[] = [];
  await expect.poll(async () => {
    payments = await api.payments(regIds);
    return payments.length;
  }, { timeout: 90_000, message: 'Summit Events Payment records' }).toBe(count);
  return payments;
}

async function hostsFor(email: string, count: number): Promise<Registration[]> {
  let regs: Registration[] = [];
  await expect.poll(async () => {
    regs = await api.hostRegistrations(email);
    return regs.length;
  }, { timeout: 60_000, message: `registrations for ${email}` }).toBe(count);
  return regs;
}

function expectTotalsMatch(payment: Payment, linked: readonly Fee[]): void {
  const t = linkedTotals(linked);
  expect(t.all, `${payment.Name}: linked Event_Fee__c sum = Payment_Amount__c`).toBe(payment.Payment_Amount__c);
  expect(t.donation, `${payment.Name}: linked Optional Donation = zBU_Donation_Amount__c`).toBe(payment.zBU_Donation_Amount__c ?? 0);
  expect(t.other, `${payment.Name}: other linked fees = zBU_Fee_Amount__c`).toBe(payment.zBU_Fee_Amount__c ?? 0);
}

// ---------------------------------------------------------------------------------------------
// One paid registration (ticket + donation)
// ---------------------------------------------------------------------------------------------
test.describe.serial('UEP-2807 one paid registration @guest', () => {
  test.describe.configure({ timeout: 300_000 });
  skipUnlessFixtures('dtsInstanceId', 'dtsTickets');

  const ticket = () => tickets().t3;
  const donation = UEP2396.donation;
  let reg: Registration;
  let payment: Payment;
  let fees: Fee[];

  test('UEP-2807-TC-001 Paying links every charged fee of the registration to the new payment', async ({ page }) => {
    const email = newEmail('single');
    api.track(email);
    const checkout = new DtsCheckout(page);
    await checkout.goToReview(email, { ticket: ticket(), donation });
    await checkout.pay();

    [reg] = await hostsFor(email, 1);
    [payment] = await paymentsFor([reg.Id], 1);
    fees = await api.fees([reg.Id]);

    const charged = fees.filter((f) => (f.Event_Fee__c ?? 0) > 0);
    expect(charged.map((f) => f.Event_Fee_Type__c).sort(), 'charged fee types').toEqual([UEP2396.eventFeeType, UEP2396.donationFeeType].sort());
    for (const f of charged) {
      expect(f.Summit_Events_Payment__c, `${f.Event_Fee_Type__c} fee "${f.Description__c}"`).toBe(payment.Id);
    }
    expect(payment.Payment_Status__c).toBe('Received');
    expect(payment.Transaction_ID__c, 'Stripe payment intent').toMatch(/^pi_/);
  });

  test('UEP-2807-TC-002 Linked fees add up to the payment amount', async () => {
    test.skip(!payment, 'Needs the payment from TC-001');
    const linked = await api.feesLinkedTo(payment.Id);
    expect(linked, 'fees linked to the payment').toHaveLength(2);
    expect(payment.Payment_Amount__c).toBe(ticket().price + amountOf(donation));
    expect(linkedTotals(linked).all).toBe(payment.Payment_Amount__c);
  });

  test('UEP-2807-TC-003 Linked donation adds up to the donation amount and the other fees to the fee amount', async () => {
    test.skip(!payment, 'Needs the payment from TC-001');
    const linked = await api.feesLinkedTo(payment.Id);
    expect(payment.zBU_Donation_Amount__c).toBe(amountOf(donation));
    expect(payment.zBU_Fee_Amount__c).toBe(ticket().price);
    expectTotalsMatch(payment, linked);
  });

  test('UEP-2807-TC-004 Fees are linked when the payment is recorded, not later', async () => {
    test.skip(!payment, 'Needs the payment from TC-001');
    // The links are already there the first time the payment can be read (TC-001), and each linked fee was last
    // written within seconds of the payment insert.
    const created = Date.parse(payment.CreatedDate);
    for (const f of fees.filter((x) => x.Summit_Events_Payment__c)) {
      const gap = Math.abs(Date.parse(f.LastModifiedDate) - created);
      expect(gap, `${f.Event_Fee_Type__c} fee written ${gap} ms from the payment insert`).toBeLessThanOrEqual(5_000);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Zero-fee registration
// ---------------------------------------------------------------------------------------------
test('UEP-2807-TC-005 Free registration creates no payment and links no fee @guest', async ({ page }) => {
  skipUnlessFixtures('freeEventInstanceId');
  test.setTimeout(240_000);
  const email = newEmail('free');
  api.track(email);
  await new FreeRegistration(page, `events/register?instanceId=${fixture('freeEventInstanceId')}`).register(email, [], []);

  const [reg] = await hostsFor(email, 1);
  await expect.poll(async () => (await api.registration(reg.Id)).Status__c, { timeout: 60_000 }).toBe('Registered');
  expect(await api.payments([reg.Id]), 'payments').toHaveLength(0);
  const fees = await api.fees([reg.Id]);
  expect(fees.filter((f) => f.Summit_Events_Payment__c), 'linked fees').toHaveLength(0);
});

// ---------------------------------------------------------------------------------------------
// Cart: multi-level event, one Stripe payment, one Payment per level, with a guest
// ---------------------------------------------------------------------------------------------
test.describe.serial('UEP-2807 cart checkout @guest', () => {
  test.describe.configure({ timeout: 300_000 });
  skipUnlessFixtures('multiLevelEventId');

  const levels = [LEVELS.L1, LEVELS.L3];
  const guest = UEP2396.cartGuest;
  let hosts: Registration[];
  let payments: Payment[];

  test('UEP-2807-TC-006 In a cart each registration\'s fees link only to that registration\'s payment', async ({ page }) => {
    const email = newEmail('cart');
    api.track(email);
    const path = `events/multi-level-event-registration?eventId=${fixture('multiLevelEventId')}`;
    await new MultiLevelRegistration(page, path).registerAndPay(levels, email, [guest], money(partyTotal(levels, 2)));

    hosts = await hostsFor(email, 2);
    payments = await paymentsFor(hosts.map((h) => h.Id), 2);
    expect(new Set(payments.map((p) => p.Transaction_ID__c)).size, 'one Stripe payment intent for the cart').toBe(1);

    for (const host of hosts) {
      const own = payments.find((p) => p.Event_Registration__c === host.Id);
      expect(own, `payment for ${host.Name}`).toBeTruthy();
      for (const f of (await api.fees([host.Id])).filter((x) => (x.Event_Fee__c ?? 0) > 0)) {
        expect(f.Summit_Events_Payment__c, `${host.Name} fee "${f.Description__c}"`).toBe(own!.Id);
      }
    }
  });

  test('UEP-2807-TC-007 Guest fees link to the host\'s payment and every cart payment adds up', async () => {
    test.skip(!payments, 'Needs the cart from TC-006');
    const guests = await api.guestRegistrations(hosts.map((h) => h.Id));
    expect(guests, 'one guest registration per level').toHaveLength(2);

    for (const g of guests) {
      const hostPayment = payments.find((p) => p.Event_Registration__c === g.Guest_Host__c)!;
      const charged = (await api.fees([g.Id])).filter((f) => (f.Event_Fee__c ?? 0) > 0);
      expect(charged.length, `charged fees on guest registration ${g.Name}`).toBeGreaterThan(0);
      for (const f of charged) expect(f.Summit_Events_Payment__c, `guest fee "${f.Description__c}"`).toBe(hostPayment.Id);
    }
    for (const p of payments) expectTotalsMatch(p, await api.feesLinkedTo(p.Id));
  });
});

// ---------------------------------------------------------------------------------------------
// Layout, metadata and existing data
// ---------------------------------------------------------------------------------------------
test.describe('UEP-2807 layout, fields and data @admin', () => {
  test('UEP-2807-TC-008 Payment layout has a Summit Events Fees related list with the required columns', async () => {
    const res = await api.sf.getRaw('ui-api/related-list-info/Summit_Events_Payment__c/Summit_Events_Fees__r');
    const info = res as { label: string; displayColumns: { label: string; fieldApiName: string }[] };
    expect(info.label).toBe(UEP2396.relatedList.label);
    const columns = info.displayColumns.map((c) => c.fieldApiName);
    expect(columns).toEqual(expect.arrayContaining([...UEP2396.relatedList.columns]));
  });

  test('UEP-2807-TC-009 Payment record page shows its linked fees in the Summit Events Fees related list', async ({ page }) => {
    test.setTimeout(240_000);
    const [recent] = await api.sf.query<{ Summit_Events_Payment__c: string }>(
      'SELECT Summit_Events_Payment__c FROM Summit_Events_Fee__c WHERE Summit_Events_Payment__c != null '
      + 'ORDER BY Summit_Events_Payment__r.CreatedDate DESC LIMIT 1',
    );
    test.skip(!recent, 'No payment with linked fees in this org yet (run TC-001 first). The related list is covered by TC-008.');
    const paymentId = recent.Summit_Events_Payment__c;
    const linked = await api.feesLinkedTo(paymentId);

    // openLightning logs in as the run's user (automation user by default) and skips if Lightning asks to verify
    // identity. The related list is also covered by TC-008.
    test.skip(!(await openLightning(page, `/lightning/r/Summit_Events_Payment__c/${paymentId}/view`)), LIGHTNING_SKIP);
    const relatedTab = page.getByRole('tab', { name: 'Related' });
    await expect(relatedTab.or(page.getByRole('link', { name: /^Summit Events Fees/ }).first())).toBeVisible({ timeout: 90_000 });
    if (await relatedTab.isVisible()) await relatedTab.click();

    const card = page.locator('article').filter({ has: page.getByRole('link', { name: /^Summit Events Fees/ }) }).first();
    await expect(card).toBeVisible({ timeout: 60_000 });
    await expect(card.getByRole('link', { name: /^Summit Events Fees/ })).toContainText(`(${linked.length})`);
    for (const header of UEP2396.relatedListHeaders) {
      await expect(card.getByText(header, { exact: true }).first(), `column ${header}`).toBeVisible();
    }
    await expect(card.getByText(linked[0].Description__c ?? '', { exact: true }).first()).toBeVisible();
  });

  test('UEP-2807-TC-010 The existing lookup is used (no new field) and Transaction ID stays a non-unique external id', async () => {
    const fee = await api.sf.describe('Summit_Events_Fee__c') as unknown as {
      fields: { name: string; type: string; referenceTo: string[] }[];
    };
    const toPayment = fee.fields.filter((f) => f.type === 'reference' && f.referenceTo.includes('Summit_Events_Payment__c'));
    expect(toPayment.map((f) => f.name), 'Fee fields that reference Payment').toEqual(['Summit_Events_Payment__c']);

    const pay = await api.sf.describe('Summit_Events_Payment__c') as unknown as {
      fields: { name: string; externalId: boolean; unique: boolean }[];
    };
    const txn = pay.fields.find((f) => f.name === 'Transaction_ID__c')!;
    expect(txn.externalId, 'Transaction_ID__c external id').toBe(true);
    expect(txn.unique, 'Transaction_ID__c unique').toBe(false);
  });

  test('UEP-2807-TC-011 Payments recorded before the deployment were not back-filled', async () => {
    skipUnlessFixtures('uep2396DeployedAt');
    const DEPLOYED_AT = deployedAt();
    const before = await api.sf.count(
      'SELECT COUNT() FROM Summit_Events_Payment__c WHERE CreatedDate < ' + DEPLOYED_AT,
    );
    expect(before, 'payments before the deployment').toBeGreaterThan(0);
    const linkedBefore = await api.sf.count(
      'SELECT COUNT() FROM Summit_Events_Fee__c WHERE Summit_Events_Payment__r.CreatedDate < ' + DEPLOYED_AT,
    );
    expect(linkedBefore, 'fees linked to payments created before the deployment').toBe(0);
  });

  test('UEP-2807-TC-012 Every Stripe payment recorded since the deployment has linked fees that add up', async () => {
    skipUnlessFixtures('uep2396DeployedAt');
    const DEPLOYED_AT = deployedAt();
    const payments = await api.sf.query<Payment>(
      'SELECT Id, Name, Event_Registration__c, Payment_Amount__c, Payment_Status__c, zBU_Fee_Amount__c, '
      + 'zBU_Donation_Amount__c, Transaction_ID__c, CreatedDate FROM Summit_Events_Payment__c '
      + `WHERE CreatedDate >= ${DEPLOYED_AT} AND Transaction_ID__c LIKE 'pi_%' AND Payment_Status__c = 'Received' `
      + 'AND Payment_Amount__c > 0 ORDER BY CreatedDate',
    );
    expect(payments.length, 'Stripe payments since the deployment').toBeGreaterThan(0);
    const linked = await api.sf.query<Fee>(
      'SELECT Id, Event_Registration__c, Event_Fee__c, Event_Fee_Type__c, Description__c, Event_Fee_Allocation__c, '
      + `Summit_Events_Payment__c, LastModifiedDate FROM Summit_Events_Fee__c WHERE Summit_Events_Payment__r.CreatedDate >= ${DEPLOYED_AT}`,
    );
    const mismatches = payments.flatMap((p) => {
      const t = linkedTotals(linked.filter((f) => f.Summit_Events_Payment__c === p.Id));
      return t.all === p.Payment_Amount__c && t.donation === (p.zBU_Donation_Amount__c ?? 0) && t.other === (p.zBU_Fee_Amount__c ?? 0)
        ? [] : [`${p.Name}: amount ${p.Payment_Amount__c}/fee ${p.zBU_Fee_Amount__c}/donation ${p.zBU_Donation_Amount__c}, linked ${t.all}/${t.other}/${t.donation}`];
    });
    expect(mismatches, `${payments.length} payments checked`).toEqual([]);
  });

  test('UEP-2807-TC-013 No fee of $0 or blank is ever linked to a payment', async () => {
    const zero = await api.sf.count(
      'SELECT COUNT() FROM Summit_Events_Fee__c WHERE Summit_Events_Payment__c != null AND (Event_Fee__c = null OR Event_Fee__c = 0)',
    );
    expect(zero).toBe(0);
  });
});
