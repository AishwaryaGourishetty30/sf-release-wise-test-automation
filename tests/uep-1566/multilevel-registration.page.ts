import { expect, type FrameLocator, type Locator, type Page } from '@playwright/test';
import { REGISTRATION_PATH, REGISTRANT, type Level, type Person } from './multilevel.data';

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Multi-level registration wizard on the Engage site, driven as the site guest user (verified 2026-11-10):
 * Your Information (level cards + registrant) → Guests → Tickets (fee lines per level) → Billing → Review → Confirmation.
 */
export class MultiLevelRegistration {
  readonly levelsHeading: Locator;
  readonly guestsHeading: Locator;
  readonly guestCount: Locator;
  readonly subtotal: Locator;
  readonly paymentDueHeading: Locator;
  readonly confirmationHeading: Locator;
  readonly nextButton: Locator;
  private readonly stripe: FrameLocator;

  /** `registrationPath` defaults to the UEPTest QA event; the R.6.0 suites pass the TEST_ORG org's event. */
  constructor(readonly page: Page, private readonly registrationPath: string = REGISTRATION_PATH) {
    this.levelsHeading = page.getByRole('heading', { name: 'Select Events to Attend' });
    this.guestsHeading = page.getByRole('heading', { level: 2, name: 'Guest Registration' });
    this.guestCount = page.getByRole('combobox', { name: 'Number of Guests' });
    // The "Subtotal:" label is its own span; its parent row also holds the amount.
    this.subtotal = page.getByText('Subtotal:', { exact: true }).locator('..');
    this.paymentDueHeading = page.getByRole('heading', { name: 'Payment Due' });
    this.confirmationHeading = page.getByText('Registration Confirmed!');
    this.nextButton = page.getByRole('button', { name: 'Next', exact: true });
    this.stripe = page.frameLocator('iframe[src*="elements-inner-accessory-target"]').first();
  }

  /** Level cards are role=checkbox with an aria-label starting "<title>, <date>, <time>, $<fee>". */
  levelCard(level: Level): Locator {
    return this.page.getByRole('checkbox', { name: new RegExp(`^${escapeRe(level.title)},`) });
  }

  guestField(index: number, field: 'First name' | 'Last name'): Locator {
    return this.page.getByRole('textbox', { name: field, exact: true }).nth(index);
  }

  async open(): Promise<void> {
    await this.page.goto(this.registrationPath);
    await expect(this.levelsHeading).toBeVisible({ timeout: 90_000 });
  }

  /** Selects the levels, fills Your Information and submits it. */
  async start(levels: readonly Level[], email: string, registrant: Person = REGISTRANT): Promise<void> {
    await this.open();
    for (const level of levels) await this.levelCard(level).click();
    await this.page.getByRole('textbox', { name: 'First Name', exact: true }).fill(registrant.first);
    await this.page.getByRole('textbox', { name: 'Last Name', exact: true }).fill(registrant.last);
    await this.page.getByRole('textbox', { name: 'Email Address', exact: true }).fill(email);
    const label = `Register for ${levels.length} Event${levels.length === 1 ? '' : 's'}`;
    await this.page.getByRole('button', { name: label }).click();
  }

  async chooseGuestCount(count: number): Promise<void> {
    await expect(this.guestsHeading).toBeVisible({ timeout: 60_000 });
    await this.guestCount.click();
    await this.page.getByRole('option', { name: String(count), exact: true }).click();
    await expect(this.guestCount).toContainText(String(count));
  }

  async addGuests(guests: readonly Person[]): Promise<void> {
    await this.chooseGuestCount(guests.length);
    for (const [i, g] of guests.entries()) {
      await this.guestField(i, 'First name').fill(g.first);
      await this.guestField(i, 'Last name').fill(g.last);
    }
  }

  /** Clicks Next until the next step shows; a click made while the step is still saving is ignored by the site. */
  async advanceTo(nextStep: Locator, timeout = 120_000): Promise<void> {
    await expect(async () => {
      if (await nextStep.isVisible()) return;
      await this.nextButton.click({ timeout: 20_000 });
      await expect(nextStep).toBeVisible({ timeout: 20_000 });
    }).toPass({ timeout });
  }

  async goToTickets(): Promise<void> {
    await this.advanceTo(this.subtotal);
  }

  async goToBilling(): Promise<void> {
    await this.advanceTo(this.paymentDueHeading);
  }

  /** Stripe ignores fill(); the card fields only register typed keystrokes. */
  async payWithTestCard(total: string): Promise<void> {
    const number = this.stripe.locator('input[name=number]');
    await expect(number).toBeVisible({ timeout: 60_000 });
    await number.pressSequentially('4242424242424242', { delay: 30 });
    await this.stripe.locator('input[name=expiry]').pressSequentially('1234', { delay: 30 });
    await this.stripe.locator('input[name=cvc]').pressSequentially('123', { delay: 30 });
    await this.stripe.locator('select[name=country]').selectOption('US');
    const zip = this.stripe.locator('input[name=postalCode]');
    if (await zip.count()) await zip.pressSequentially('02215', { delay: 30 });
    await this.page.getByRole('button', { name: 'Continue to Review' }).click();
    await this.page.getByRole('button', { name: `Pay ${total}` }).click();
    await expect(this.confirmationHeading).toBeVisible({ timeout: 120_000 });
  }

  /** Everything up to a paid confirmation. */
  async registerAndPay(levels: readonly Level[], email: string, guests: readonly Person[], total: string): Promise<void> {
    await this.start(levels, email);
    if (guests.length) await this.addGuests(guests);
    await this.goToTickets();
    await this.goToBilling();
    await this.payWithTestCard(total);
  }

  main(): Locator {
    return this.page.getByRole('main');
  }
}
