import { expect, type Locator, type Page } from '@playwright/test';
import { frontdoorUrl } from '../../common/org-session';
import { UEP2538 } from './test-data-2538';

/**
 * Summit Events check-in page (Visualforce SummitEventsCheckInPage), staff view and kiosk view (?kiosk=1),
 * opened as the run's user through a one-time frontdoor login (automation user: no MFA).
 * The page has no ARIA roles on its results / card, so those use the page's own ids and classes.
 */
export class CheckInPage {
  readonly event: Locator;
  readonly code: Locator;
  readonly search: Locator;
  readonly searchButton: Locator;
  readonly results: Locator;
  readonly card: Locator;
  readonly toast: Locator;

  constructor(readonly page: Page) {
    this.event = page.getByRole('combobox', { name: 'Event' });
    this.code = page.getByRole('textbox', { name: 'Scan or enter code' });
    this.search = page.getByRole('searchbox', { name: /^Search by name/ });
    this.searchButton = page.getByRole('button', { name: 'Search', exact: true });
    this.results = page.locator('#results > li');
    this.card = page.locator('#attendee');
    this.toast = page.locator('#toast');
  }

  async open(kiosk = false): Promise<void> {
    await this.page.goto(await frontdoorUrl(kiosk ? UEP2538.kioskPage : UEP2538.page));
    await expect(this.event).toBeVisible({ timeout: 90_000 });
    // Events load by remote action after the page renders.
    await expect(this.event.locator('option')).not.toHaveCount(1, { timeout: 60_000 });
  }

  async selectEvent(name: string): Promise<void> {
    await this.event.selectOption({ label: name });
  }

  async searchFor(term: string): Promise<void> {
    await this.search.fill(term);
    await this.searchButton.click();
  }

  result(name: string): Locator {
    return this.results.filter({ has: this.page.locator('.r-name', { hasText: name }) });
  }

  async enterCode(code: string): Promise<void> {
    await this.code.fill(code);
    await this.code.press('Enter');
  }

  /** Card buttons. */
  /** The event's own button (a direct child of the card); session buttons sit in the sessions list. */
  checkInButton(): Locator { return this.card.locator(':scope > button').filter({ hasText: /^Check in$/ }); }
  undoButton(): Locator { return this.card.locator(':scope > button').filter({ hasText: /^Undo check-in$/ }); }
  sessionRow(title: string): Locator { return this.card.locator('ul.sessions > li').filter({ hasText: title }); }

  /**
   * Calls a SummitEventsCheckInController remote action straight from the page, the way the page's buttons do, so a
   * test can check what the server does when the button isn't there (blocked status).
   */
  async remote<T>(action: string, ...args: unknown[]): Promise<{ status: boolean; message?: string; result: T }> {
    const res = await this.page.evaluate(([name, params]) => new Promise((resolve) => {
      const vf = (window as unknown as { Visualforce: { remoting: { Manager: { invokeAction: (...a: unknown[]) => void } } } }).Visualforce;
      vf.remoting.Manager.invokeAction(`SummitEventsCheckInController.${name}`, ...(params as unknown[]),
        (result: unknown, ev: { status: boolean; message?: string }) => resolve({ status: ev.status, message: ev.message, result }),
        { escape: false, timeout: 30_000 });
    }), [action, args] as const);
    return res as { status: boolean; message?: string; result: T };
  }
}
