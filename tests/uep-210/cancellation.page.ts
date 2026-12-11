import { expect, type Locator, type Page } from '@playwright/test';
import {
  REGISTER_PATH, REGISTRANT, TEXT, cancelPath, myRegistrationPath, type Person, type SessionTitle,
} from './cancellation.data';

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Free single-instance registration on the Engage site as the logged-out site user (verified 2026-11-10):
 * Your Information → Guests → Select Your Sessions → Tickets (no charge) → Review → Confirmation.
 */
export class FreeRegistration {
  /** `registerPath` defaults to the UEPTest QA event; the R.6.0 suites pass the TEST_ORG org's instance. */
  constructor(private readonly page: Page, private readonly registerPath: string = REGISTER_PATH) {}

  private get next(): Locator {
    return this.page.getByRole('button', { name: 'Next', exact: true });
  }

  /** Clicks Next until the next step shows; a click made while the step is still saving is ignored by the site. */
  private async advanceTo(nextStep: Locator): Promise<void> {
    await expect(async () => {
      if (await nextStep.isVisible()) return;
      await this.next.click({ timeout: 20_000 });
      await expect(nextStep).toBeVisible({ timeout: 20_000 });
    }).toPass({ timeout: 120_000 });
  }

  async register(email: string, guests: readonly Person[], sessions: readonly SessionTitle[]): Promise<void> {
    await this.page.goto(this.registerPath);
    const first = this.page.getByLabel(/^\*?\s*First Name$/);
    await expect(first).toBeVisible({ timeout: 90_000 });
    await first.fill(REGISTRANT.first);
    await this.page.getByLabel(/^\*?\s*Last Name$/).fill(REGISTRANT.last);
    await this.page.getByLabel(/^\*?\s*Email$/).fill(email);

    await this.advanceTo(this.page.getByRole('heading', { level: 2, name: 'Guest Registration' }));
    if (guests.length) {
      await this.page.getByRole('combobox', { name: 'Number of Guests' }).click();
      await this.page.getByRole('option', { name: String(guests.length), exact: true }).click();
      for (const [i, g] of guests.entries()) {
        await this.page.getByRole('textbox', { name: 'First name', exact: true }).nth(i).fill(g.first);
        await this.page.getByRole('textbox', { name: 'Last name', exact: true }).nth(i).fill(g.last);
      }
    }

    await this.advanceTo(this.page.getByRole('heading', { name: 'Select Your Sessions' }));
    for (const s of sessions) await this.page.getByRole('checkbox', { name: new RegExp(`^${escapeRe(s)},`) }).check();

    await this.advanceTo(this.page.getByText('There is no charge to register for this event.'));
    const complete = this.page.getByRole('button', { name: 'Complete registration' });
    await this.advanceTo(complete);
    await complete.click();
    await expect(this.page.getByText('Registration Confirmed!')).toBeVisible({ timeout: 90_000 });
  }
}

/** events/my-registration?eventInfo=… with the UEP-210 "Cancel My Registration" button. */
export class MyRegistrationPage {
  readonly cancelButton: Locator;
  readonly confirmPrompt: Locator;
  readonly yesButton: Locator;
  readonly keepButton: Locator;
  readonly cancelledNotice: Locator;

  constructor(readonly page: Page) {
    this.cancelButton = page.getByRole('button', { name: 'Cancel My Registration', exact: true });
    this.confirmPrompt = page.getByText(TEXT.confirmPrompt);
    this.yesButton = page.getByRole('button', { name: 'Yes, Cancel My Registration' });
    this.keepButton = page.getByRole('button', { name: 'Keep My Registration' });
    this.cancelledNotice = page.getByText(TEXT.cancelledNotice);
  }

  main(): Locator {
    return this.page.getByRole('main');
  }

  /** The status badge (REGISTERED / CANCELLED), upper-cased only by CSS. */
  status(value: 'Registered' | 'Cancelled'): Locator {
    return this.main().getByText(new RegExp(`^${value}$`, 'i'));
  }

  async open(eventInfo: string): Promise<void> {
    await this.page.goto(myRegistrationPath(eventInfo));
    await expect(this.main().getByText(/^Registrant:/)).toBeVisible({ timeout: 90_000 });
  }

  async cancel(): Promise<void> {
    await this.cancelButton.click();
    await this.yesButton.click();
    await expect(this.cancelledNotice).toBeVisible({ timeout: 60_000 });
  }
}

/** events/cancel?eventInfo=… — the cancel page linked from the confirmation email. */
export class CancelPage {
  readonly heading: Locator;
  readonly cancelButton: Locator;
  readonly done: Locator;

  constructor(readonly page: Page) {
    this.heading = page.getByText('Cancel Your Registration', { exact: true });
    this.cancelButton = page.getByRole('button', { name: 'Cancel My Registration', exact: true });
    this.done = page.getByText(TEXT.cancelPageDone, { exact: true });
  }

  main(): Locator {
    return this.page.getByRole('main');
  }

  async open(eventInfo: string): Promise<void> {
    await this.page.goto(cancelPath(eventInfo));
    await expect(this.heading.or(this.done)).toBeVisible({ timeout: 90_000 });
  }
}
