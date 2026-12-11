import { expect, type Locator, type Page } from '@playwright/test';
import { MultiLevelRegistration } from '../../tests/uep-1566/multilevel-registration.page';
import type { Level, Person } from '../../tests/uep-1566/multilevel.data';
import { UEP1579 } from './test-data-1579';

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** "Event Registration Number: <evr>", with or without a space between the label and number elements. */
export const numberText = (evr: string): RegExp => new RegExp(`Event Registration Number:\\s*${escapeRe(evr)}(?!\\d)`);
const EVR_IN_TEXT = /Event Registration Number:\s*(EVR-\d+)/g;

/**
 * The registration confirmation page (summitEventsConfirmation LWC) as the logged-out site user, plus the free
 * multi-level registration that leads to it (verified in UEPTest 2026-12-01):
 * Your Information (date cards) → Guests → Tickets ("no charge") → Review → Complete registration → Confirmation.
 */
export class Confirmation1579 {
  readonly main: Locator;
  readonly heading: Locator;

  constructor(readonly page: Page) {
    this.main = page.getByRole('main');
    this.heading = page.getByText(UEP1579.confirmed);
  }

  /** Free multi-level registration for the given dates and guests, up to the confirmation page. */
  async registerMultiLevelFree(path: string, levels: readonly Level[], email: string, guests: readonly Person[]): Promise<void> {
    const reg = new MultiLevelRegistration(this.page, path);
    await reg.start(levels, email, UEP1579.registrant);
    if (guests.length) await reg.addGuests(guests);
    else await expect(reg.guestsHeading).toBeVisible({ timeout: 60_000 });
    await reg.advanceTo(this.page.getByText('There is no charge to register for this event.'));
    const complete = this.page.getByRole('button', { name: 'Complete registration' });
    await reg.advanceTo(complete);
    await complete.click();
    await this.waitForNumbers();
  }

  /** The confirmation renders, then loads its registrations; wait until at least one number shows. */
  async waitForNumbers(): Promise<void> {
    await expect(this.heading).toBeVisible({ timeout: 120_000 });
    await expect(this.main.getByText(UEP1579.label).first()).toBeVisible({ timeout: 60_000 });
  }

  /** Every EVR number shown after "Event Registration Number:", in page order. */
  async numbers(): Promise<string[]> {
    const text = await this.main.innerText();
    return [...text.matchAll(EVR_IN_TEXT)].map((m) => m[1]);
  }

  async text(): Promise<string> {
    return this.main.innerText();
  }

  /** The innermost element holding all the given texts (a date block or a guest block). */
  blockWith(...texts: (string | RegExp)[]): Locator {
    let loc = this.main.locator('*');
    for (const t of texts) loc = loc.filter({ hasText: typeof t === 'string' ? new RegExp(escapeRe(t)) : t });
    return loc.last();
  }

  /** EVR numbers inside one block. */
  async numbersIn(block: Locator): Promise<string[]> {
    return [...(await block.innerText()).matchAll(EVR_IN_TEXT)].map((m) => m[1]);
  }

  /** Vertical order inside a block: true when the number's label sits below the title. */
  async numberIsBelowTitle(block: Locator, title: string, evr: string): Promise<boolean> {
    const t = await block.getByText(title, { exact: true }).first().boundingBox();
    const n = await block.getByText(new RegExp(escapeRe(evr))).first().boundingBox();
    if (!t || !n) throw new Error(`No layout box for "${title}" or ${evr}`);
    return n.y >= t.y + t.height - 1;
  }
}
