import { expect, type Locator, type Page } from '@playwright/test';
import { fixture } from './org';
import { PHONE, STRIPE_TEST_CARD, UEP2396, amountOf, type DonationAmount, type Ticket } from './test-data';

export { amountOf, type DonationAmount, type Ticket };

/**
 * The org's ticketed checkout instance (fixtures.dtsInstanceId: Digital Transformation Summit S-000054 in UEPTest):
 * ticketed, donation step, Stripe test mode. Guard specs with skipUnlessFixtures('dtsInstanceId', 'dtsTickets').
 */
export const registerPath = (): string => `events/register?instanceId=${fixture('dtsInstanceId')}`;

/** The two ticket types offered on that instance (fixtures.dtsTickets). */
export const tickets = (): { t2: Ticket; t3: Ticket } => fixture('dtsTickets');

/**
 * Types the Stripe test card into the Billing step's card element (test mode only).
 * Stripe ignores fill(); the card fields only register typed keystrokes.
 */
export async function enterStripeTestCard(page: Page): Promise<void> {
  const stripe = page.frameLocator('iframe[src*="elements-inner-accessory-target"]').first();
  const number = stripe.locator('input[name=number]');
  await expect(number).toBeVisible({ timeout: 60_000 });
  await number.pressSequentially(STRIPE_TEST_CARD.number, { delay: 30 });
  await stripe.locator('input[name=expiry]').pressSequentially(STRIPE_TEST_CARD.expiry, { delay: 30 });
  await stripe.locator('input[name=cvc]').pressSequentially(STRIPE_TEST_CARD.cvc, { delay: 30 });
  await stripe.locator('select[name=country]').selectOption(STRIPE_TEST_CARD.country);
  const zip = stripe.locator('input[name=postalCode]');
  if (await zip.count()) await zip.pressSequentially(STRIPE_TEST_CARD.postalCode, { delay: 30 });
}

/** UEP-2808: SummitEventsRegistrationService.PAID_FEES_LOCKED_MESSAGE (deployed 2026-11-13). */
export const PAID_FEES_LOCKED_MESSAGE = UEP2396.paidFeesLockedMessage;

/**
 * Public registration on the Engage site as the logged-out site user (verified 2026-11-16):
 * Your Information → Guests → Select Your Sessions → Tickets → Donation → Billing → Review → Confirmation.
 */
export class DtsCheckout {
  readonly nextButton: Locator;
  readonly backButton: Locator;
  readonly payButton: Locator;
  readonly confirmationHeading: Locator;
  readonly ticketsStep: Locator;
  readonly donationStep: Locator;
  readonly billingStep: Locator;
  readonly reviewStep: Locator;
  readonly firstName: Locator;
  readonly lockedMessage: Locator;

  constructor(readonly page: Page) {
    this.nextButton = page.getByRole('button', { name: /^Next/ });
    this.backButton = page.getByRole('button', { name: /^(« )?Back$/ });
    this.payButton = page.getByRole('button', { name: /^Pay \$/ });
    this.confirmationHeading = page.getByText('Registration Confirmed!');
    this.ticketsStep = page.getByText('SELECT TICKETS');
    this.donationStep = page.getByRole('button', { name: 'No thank you' });
    this.billingStep = page.getByRole('heading', { name: 'Payment Due' });
    this.reviewStep = this.payButton;
    this.firstName = page.getByLabel(/^\*?\s*First Name$/);
    this.lockedMessage = page.getByText(PAID_FEES_LOCKED_MESSAGE);
  }

  /** Runs every step up to Review (card entered, not yet paid). */
  async goToReview(email: string, opts: { ticket: Ticket; donation?: DonationAmount }): Promise<void> {
    await this.page.goto(registerPath());
    await this.fillYourInformation(email);
    await this.nextButton.click();

    await expect(this.page.getByRole('heading', { level: 2, name: 'Guest Registration' })).toBeVisible({ timeout: 60_000 });
    await this.advanceTo(this.page.getByRole('heading', { name: 'Select Your Sessions' }));
    await this.advanceTo(this.ticketsStep);

    await this.setTicket(opts.ticket);
    await this.advanceTo(this.donationStep);
    await this.chooseDonation(opts.donation);
    await this.advanceTo(this.billingStep);

    await this.enterCard();
    await this.page.getByRole('button', { name: 'Continue to Review' }).click();
    await expect(this.payButton).toBeVisible({ timeout: 60_000 });
  }

  async pay(): Promise<void> {
    await this.payButton.click();
    await expect(this.confirmationHeading).toBeVisible({ timeout: 120_000 });
  }

  /** Clicks Next until the next step shows; a click made while the step is still saving is ignored by the site. */
  async advanceTo(nextStep: Locator, timeout = 120_000): Promise<void> {
    await expect(async () => {
      if (await nextStep.isVisible()) return;
      await this.nextButton.click({ timeout: 20_000 });
      await expect(nextStep).toBeVisible({ timeout: 20_000 });
    }).toPass({ timeout });
  }

  /** Clicks Back until the earlier step shows. */
  async backTo(step: Locator): Promise<void> {
    await expect(async () => {
      if (await step.isVisible()) return;
      await this.backButton.click({ timeout: 20_000 });
      await expect(step).toBeVisible({ timeout: 20_000 });
    }).toPass({ timeout: 120_000 });
  }

  async fillYourInformation(email: string): Promise<void> {
    await expect(this.firstName).toBeVisible({ timeout: 90_000 });
    await this.firstName.fill(UEP2396.registrant.first);
    await this.page.getByLabel(/^\*?\s*Last Name$/).fill(UEP2396.registrant.last);
    await this.page.getByLabel(/^\*?\s*Email$/).fill(email);
    await this.page.getByLabel('Please provide either a home or mobile number').first().fill(PHONE);

    const expectations = this.page.getByRole('textbox', { name: 'What are your expectations from this event?' });
    if (await expectations.count()) await expectations.fill(UEP2396.expectationsAnswer);

    const primaryReason = this.page.getByRole('combobox', { name: 'What is your primary reason for attending this event?' });
    if (await primaryReason.count()) {
      await primaryReason.click();
      await this.page.getByRole('option').filter({ hasNotText: /^Select\.\.\.$/ }).first().click();
    }
  }

  private ticketRow(ticket: Ticket): Locator {
    // Innermost element holding both the ticket name and one quantity control.
    return this.page.locator('div').filter({ has: this.page.getByText(ticket.name, { exact: true }) })
      .filter({ has: this.page.getByRole('spinbutton', { name: 'Quantity' }) })
      .last();
  }

  /** Leaves exactly one admission ticket of the given type (party of one), every other type at 0. */
  async setTicket(ticket: Ticket): Promise<void> {
    await expect(this.ticketRow(ticket)).toBeVisible({ timeout: 30_000 });
    for (const other of Object.values(tickets())) {
      const row = this.ticketRow(other);
      // Not every ticket type is offered on every instance (instance 3 has Ticket 2 and ticket 3 only).
      if (!(await row.count())) continue;
      const qty = row.getByRole('spinbutton', { name: 'Quantity' });
      const want = other.name === ticket.name ? '1' : '0';
      await expect(async () => {
        const now = Number(await qty.inputValue());
        if (now > Number(want)) await row.getByRole('button', { name: 'Decrease quantity' }).click();
        if (now < Number(want)) await row.getByRole('button', { name: 'Increase quantity' }).click();
        await expect(qty).toHaveValue(want, { timeout: 2_000 });
      }).toPass({ timeout: 30_000 });
    }
  }

  async chooseDonation(donation?: DonationAmount): Promise<void> {
    await this.page.getByRole('button', { name: donation ?? 'No thank you', exact: true }).click();
  }

  /** From the Billing step: card, Review, Pay. Returns the amount on the Pay button. */
  async payFromBilling(): Promise<number> {
    await expect(this.billingStep).toBeVisible({ timeout: 60_000 });
    await this.enterCard();
    await this.page.getByRole('button', { name: 'Continue to Review' }).click();
    await expect(this.payButton).toBeVisible({ timeout: 60_000 });
    const label = (await this.payButton.textContent()) ?? '';
    await this.pay();
    return Number(label.replace(/[^0-9.]/g, ''));
  }

  private async enterCard(): Promise<void> {
    await enterStripeTestCard(this.page);
  }

  /**
   * Opens a second tab on the same registration, the way a registrant gets one by duplicating the tab:
   * same SummitEvents cookie (shared by the browser context) and a copy of this tab's saved progress,
   * then a refresh, which is what makes the site resume (claimPageReload). From Review the site resumes
   * at Billing while money is owed.
   */
  async openSecondTab(): Promise<DtsCheckout> {
    const saved = await this.page.evaluate(() => JSON.stringify(Object.entries(sessionStorage)));
    const tab = await this.page.context().newPage();
    await tab.goto(registerPath());
    await tab.evaluate((entries) => {
      for (const [k, v] of JSON.parse(entries) as [string, string][]) sessionStorage.setItem(k, v);
    }, saved);
    await tab.reload();
    const second = new DtsCheckout(tab);
    await expect(second.billingStep).toBeVisible({ timeout: 90_000 });
    return second;
  }
}
