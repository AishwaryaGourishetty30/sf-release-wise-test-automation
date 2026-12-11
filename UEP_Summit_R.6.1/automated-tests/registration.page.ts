import { expect, type Locator, type Page } from '@playwright/test';
import { PHONE } from '../../UEP_Summit_R.6.0/automated-tests/test-data';

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Guest registration on the Engage site as the logged-out site user, for the throwaway QAR6A events (questions,
 * guests and donation off): Your Information → (Select Your Sessions) → (Tickets / no charge) → Review → Confirmation.
 * Steps the event does not use are skipped by the site, so this clicks Next until "Complete registration" shows.
 */
export class GuestRegistration {
  readonly confirmed: Locator;
  private readonly next: Locator;
  private readonly complete: Locator;

  constructor(private readonly page: Page) {
    this.confirmed = page.getByText('Registration Confirmed!');
    this.next = page.getByRole('button', { name: 'Next', exact: true });
    this.complete = page.getByRole('button', { name: 'Complete registration' });
  }

  async open(instanceId: string): Promise<Locator> {
    await this.page.goto(`events/register?instanceId=${instanceId}`);
    const first = this.page.getByLabel(/^\*?\s*First Name$/);
    await expect(first).toBeVisible({ timeout: 90_000 });
    return first;
  }

  sessionCheckbox(title: string): Locator {
    return this.page.getByRole('checkbox', { name: new RegExp(`^${escapeRe(title)}`) });
  }

  /**
   * Registers one person. When `session` is given, the session must be offered on the sessions step and is chosen.
   * Returns whether the session was offered.
   */
  async register(instanceId: string, person: { first: string; last: string }, email: string, session?: string): Promise<{ sessionOffered: boolean }> {
    const first = await this.open(instanceId);
    await first.fill(person.first);
    await this.page.getByLabel(/^\*?\s*Last Name$/).fill(person.last);
    await this.page.getByLabel(/^\*?\s*Email$/).fill(email);
    const phone = this.page.getByLabel('Please provide either a home or mobile number').first();
    if (await phone.count()) await phone.fill(PHONE);

    let sessionOffered = false;
    // A click made while a step is still saving is ignored by the site, so each round re-checks where it is.
    await expect(async () => {
      if (await this.complete.isVisible()) return;
      if (session) {
        const box = this.sessionCheckbox(session);
        if (await box.isVisible()) {
          sessionOffered = true;
          if (!(await box.isChecked())) await box.check();
        }
      }
      await this.next.click({ timeout: 15_000 });
      await expect(this.complete).toBeVisible({ timeout: 15_000 });
    }).toPass({ timeout: 240_000 });

    await this.complete.click();
    await expect(this.confirmed).toBeVisible({ timeout: 90_000 });
    return { sessionOffered };
  }
}
