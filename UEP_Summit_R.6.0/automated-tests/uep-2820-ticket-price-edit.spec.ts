/**
 * UEP-2820 — Ticket price can be edited after a Ticket Type is saved (UEP-2820_Ticket_Price_Edit_Test_Cases.xlsx).
 * Rule checks through the REST / Tooling API on throwaway ticketed events; the "existing lines keep their price, new
 * registrations get the new price" check through the Engage registration form as a logged-out guest. Registrations stop
 * at the Billing step: the ticket line (Unit_Price__c) is written when the Tickets step is saved, so no payment is made.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { AdvancementApi, PREFIX, newEmail } from './advancement.api';
import { skipUnlessFixtures } from './org';
import { PHONE, UEP2820 } from './test-data';

skipUnlessFixtures('basicTemplateEventId', 'ticketedTemplateEventId');

const TICKET = 'Summit_Events_Ticket_Type__c';
const COST_CENTER = UEP2820.costCenterCode;
const { firstPrice, changedPrice } = UEP2820;
const money = (n: number) => `$${n.toFixed(2)}`;

let api: AdvancementApi;
test.beforeAll(async () => { api = await AdvancementApi.connect(); });
test.afterAll(async () => {
  await api?.cleanup();
  await api?.dispose();
});

async function ticketType(fields: Record<string, unknown>): Promise<string> {
  return api.sf.create(TICKET, { Active__c: true, Quantity_Available__c: 50, Display_Order__c: 1, ...fields });
}
const priceOf = async (id: string) => (await api.sf.get<{ Price__c: number | null }>(TICKET, id, ['Price__c'])).Price__c;

test.describe('UEP-2820 rules @api', () => {
  test('UEP-2820-TC-001 Price_Not_Editable_After_Create no longer applies (removed or inactive)', async () => {
    const vr = await api.validationRule(TICKET, UEP2820.removedRule);
    if (vr) test.info().annotations.push({ type: 'note', description: `Rule is still in the org, Active=${vr.Active} (AC says remove)` });
    expect(vr?.Active ?? false, 'rule active').toBe(false);
  });

  test('UEP-2820-TC-002 zBU_Cost_Center_Required_When_Priced description no longer says "Price is create-only"', async () => {
    const vr = await api.validationRule(TICKET, UEP2820.costCenterRule);
    expect(vr, 'rule exists').toBeDefined();
    expect(vr!.Active, 'still active').toBe(true);
    expect(vr!.Description ?? '').not.toMatch(/create-only/i);
  });

  test('UEP-2820-TC-003 A Coordinator can change the Price on a saved event-level Ticket Type', async () => {
    const event = await api.createEvent('2820 event ticket', { zBU_Cost_Center_Code__c: COST_CENTER }, { ticketed: true });
    const id = await ticketType({ Event__c: event.id, Name: `${PREFIX} event-level`, Price__c: 10 });
    expect((await api.tryUpdate(TICKET, id, { Price__c: 12.5 })).error).toBeUndefined();
    expect(await priceOf(id)).toBe(12.5);
  });

  test('UEP-2820-TC-004 A Coordinator can change the Price on a saved instance-level Ticket Type', async () => {
    const event = await api.createEvent('2820 instance ticket', { zBU_Cost_Center_Code__c: COST_CENTER }, { ticketed: true });
    const instanceId = await api.createInstance(event.id, `${PREFIX} 2820 instance ticket`, event.date);
    const id = await ticketType({ Event_Instance__c: instanceId, Name: `${PREFIX} instance-level`, Price__c: 20 });
    expect((await api.tryUpdate(TICKET, id, { Price__c: 18 })).error).toBeUndefined();
    expect(await priceOf(id)).toBe(18);
  });

  test('UEP-2820-TC-005 Price is still required, and can still be $0.00', async () => {
    const event = await api.createEvent('2820 required', { zBU_Cost_Center_Code__c: COST_CENTER }, { ticketed: true });
    const id = await ticketType({ Event__c: event.id, Name: `${PREFIX} required`, Price__c: 10 });
    const blank = await api.tryUpdate(TICKET, id, { Price__c: null });
    expect(blank.error, 'blank price refused').toMatch(/Price/i);
    expect((await api.tryUpdate(TICKET, id, { Price__c: 0 })).error, '$0.00 accepted').toBeUndefined();
    expect(await priceOf(id)).toBe(0);
  });

  test('UEP-2820-TC-006 Raising a price from $0.00 is still blocked when no cost center is set', async () => {
    const event = await api.createEvent('2820 no cost center', { zBU_Cost_Center_Code__c: null, Event_Status__c: 'Draft' }, { ticketed: true });
    const id = await ticketType({ Event__c: event.id, Name: `${PREFIX} free`, Price__c: 0 });
    const r = await api.tryUpdate(TICKET, id, { Price__c: 5 });
    expect(r.error).toBe(UEP2820.costCenterMessage);
    expect(await priceOf(id)).toBe(0);
  });

  test('UEP-2820-TC-007 Raising a price from $0.00 saves once the event has a cost center', async () => {
    const event = await api.createEvent('2820 with cost center', { zBU_Cost_Center_Code__c: COST_CENTER }, { ticketed: true });
    const id = await ticketType({ Event__c: event.id, Name: `${PREFIX} free to paid`, Price__c: 0 });
    expect((await api.tryUpdate(TICKET, id, { Price__c: 5 })).error).toBeUndefined();
    expect(await priceOf(id)).toBe(5);
  });

  for (const report of UEP2820.reports) {
    test(`UEP-2820-TC-008 Report ${report} shows the ticket line price (Unit_Price__c), not the ticket type's current price`, async () => {
      const columns = await api.reportColumns(report);
      expect(columns.some((c) => /Unit_Price__c$/.test(c)), `Unit_Price__c column in ${columns.join(', ')}`).toBe(true);
      expect(columns.filter((c) => /(^|\.)Price__c$/.test(c)), 'ticket type Price__c column').toEqual([]);
    });
  }
});

/** Engage registration on the throwaway ticketed instance (logged out). */
class TicketCheckout {
  readonly nextButton: Locator;
  readonly ticketsStep: Locator;
  readonly billingStep: Locator;

  constructor(readonly page: Page) {
    this.nextButton = page.getByRole('button', { name: /^Next/ });
    this.ticketsStep = page.getByText('SELECT TICKETS');
    this.billingStep = page.getByRole('heading', { name: 'Payment Due' });
  }

  ticketRow(name: string): Locator {
    return this.page.locator('div').filter({ has: this.page.getByText(name, { exact: true }) })
      .filter({ has: this.page.getByRole('spinbutton', { name: 'Quantity' }) })
      .last();
  }

  /** Clicks Next until the step shows; a click made while the page is still saving is ignored by the site. */
  async advanceTo(step: Locator): Promise<void> {
    await expect(async () => {
      if (await step.isVisible()) return;
      await this.nextButton.click({ timeout: 20_000 });
      await expect(step).toBeVisible({ timeout: 20_000 });
    }).toPass({ timeout: 150_000 });
  }

  async toTickets(instanceId: string, email: string): Promise<void> {
    await this.page.goto(`events/register?instanceId=${instanceId}`);
    const first = this.page.getByLabel(/^\*?\s*First Name$/);
    await expect(first).toBeVisible({ timeout: 90_000 });
    await first.fill(UEP2820.registrant.first);
    await this.page.getByLabel(/^\*?\s*Last Name$/).fill(UEP2820.registrant.last);
    await this.page.getByLabel(/^\*?\s*Email$/).fill(email);
    const phone = this.page.getByLabel('Please provide either a home or mobile number').first();
    if (await phone.count()) await phone.fill(PHONE);
    await this.advanceTo(this.ticketsStep);
  }

  async buyOneAndContinue(name: string): Promise<void> {
    const row = this.ticketRow(name);
    const qty = row.getByRole('spinbutton', { name: 'Quantity' });
    await expect(async () => {
      if (Number(await qty.inputValue()) < 1) await row.getByRole('button', { name: 'Increase quantity' }).click();
      await expect(qty).toHaveValue('1', { timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await this.advanceTo(this.billingStep);
  }
}

test.describe.serial('UEP-2820 price change and existing / new registrations @ui', () => {
  const ticketName = UEP2820.ticketName;
  let instanceId: string;
  let ticketId: string;
  let firstRegistration: string;

  test.beforeAll(async () => {
    const event = await api.createEvent('2820 checkout', { zBU_Cost_Center_Code__c: COST_CENTER }, { ticketed: true });
    instanceId = await api.createInstance(event.id, `${PREFIX} 2820 checkout ${Date.now()}`, event.date);
    ticketId = await ticketType({ Event_Instance__c: instanceId, Name: ticketName, Price__c: firstPrice });
  });

  test('UEP-2820-TC-009 A registration made at $10.00 gets a $10.00 ticket line', async ({ page }) => {
    const email = newEmail('p2820a');
    api.track(email);
    const checkout = new TicketCheckout(page);
    await checkout.toTickets(instanceId, email);
    await expect(checkout.ticketRow(ticketName)).toContainText(money(firstPrice));
    await checkout.buyOneAndContinue(ticketName);
    const reg = await api.registrationByEmail(email);
    expect(reg, 'registration saved').toBeDefined();
    firstRegistration = reg!.Id;
    const lines = await api.ticketLines(firstRegistration);
    expect(lines.map((l) => [l.Ticket_Type__c, l.Quantity__c, l.Unit_Price__c])).toEqual([[ticketId, 1, firstPrice]]);
  });

  test('UEP-2820-TC-010 The price can be changed after tickets are sold; the earlier line keeps $10.00', async () => {
    test.skip(!firstRegistration, 'Needs the registration from TC-009');
    expect((await api.tryUpdate(TICKET, ticketId, { Price__c: changedPrice })).error, 'save after a sale').toBeUndefined();
    expect(await priceOf(ticketId)).toBe(changedPrice);
    const lines = await api.ticketLines(firstRegistration);
    expect(lines.map((l) => l.Unit_Price__c), 'existing line unchanged').toEqual([firstPrice]);
  });

  test('UEP-2820-TC-011 A new registration after the change is shown and charged the new price ($15.00)', async ({ page }) => {
    const email = newEmail('p2820b');
    api.track(email);
    const checkout = new TicketCheckout(page);
    await checkout.toTickets(instanceId, email);
    await expect(checkout.ticketRow(ticketName), 'picker shows the new price').toContainText(money(changedPrice));
    await checkout.buyOneAndContinue(ticketName);
    await expect(page.getByText(money(changedPrice)).first(), 'amount due').toBeVisible();
    const reg = await api.registrationByEmail(email);
    expect(reg, 'registration saved').toBeDefined();
    const lines = await api.ticketLines(reg!.Id);
    expect(lines.map((l) => l.Unit_Price__c)).toEqual([changedPrice]);
  });
});
