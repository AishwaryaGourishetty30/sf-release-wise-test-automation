import { expect, type Locator, type Page } from '@playwright/test';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** Card description styling from summitEventsEventList.css (.summit-events-card-desc). */
export const DESCRIPTION_STYLE = { color: 'rgb(107, 114, 128)', fontSize: '13px', lineHeightPx: 13 * 1.6 } as const;

/**
 * Public events list (summitEventsEventList) on the Engage home page, as a logged-out visitor sees it.
 * The list and lightning-formatted-rich-text use open shadow roots; Playwright CSS and role locators pierce them.
 */
export class EventListPage {
  readonly monthTitle: Locator;
  readonly nextMonth: Locator;
  readonly previousMonth: Locator;
  readonly cards: Locator;

  constructor(readonly page: Page) {
    this.monthTitle = page.locator('.se-month-title');
    this.nextMonth = page.getByRole('button', { name: 'Next month' });
    this.previousMonth = page.getByRole('button', { name: 'Previous month' });
    this.cards = page.locator('.summit-events-event-card:not(.se-skeleton-card)');
  }

  async goto(): Promise<void> {
    await this.page.goto('./');
    await expect(this.monthTitle).toHaveText(/^[A-Z][a-z]+ \d{4}$/, { timeout: 60_000 });
  }

  /** Pages the list to the month containing the date (YYYY-MM-DD). */
  async showMonthOf(isoDate: string): Promise<void> {
    const [year, month] = isoDate.split('-').map(Number);
    const target = `${MONTH_NAMES[month - 1]} ${year}`;
    for (let i = 0; i < 24; i++) {
      const current = (await this.monthTitle.textContent())?.trim() ?? '';
      if (current === target) return;
      const [name, y] = current.split(' ');
      const diff = (year * 12 + month - 1) - (Number(y) * 12 + MONTH_NAMES.indexOf(name));
      await (diff > 0 ? this.nextMonth : this.previousMonth).click();
      await expect(this.monthTitle).not.toHaveText(current);
    }
    throw new Error(`Could not page the event list to ${target}`);
  }

  /** Opens the list and returns the card for the title (waits for it to load). */
  async openCard(title: string, isoDate: string): Promise<Locator> {
    await this.goto();
    await this.showMonthOf(isoDate);
    const card = this.card(title);
    await expect(card).toBeVisible({ timeout: 60_000 });
    return card;
  }

  card(title: string): Locator {
    return this.cards.filter({ has: this.page.getByRole('heading', { level: 3, name: title, exact: true }) });
  }

  /** The clamped description box on the card. */
  descriptionBox(card: Locator): Locator {
    return card.locator('.summit-events-card-desc');
  }

  /** The rendered rich text inside lightning-formatted-rich-text's shadow root. */
  description(card: Locator): Locator {
    return card.locator('.summit-events-card-desc [part="formatted-rich-text"]');
  }
}
