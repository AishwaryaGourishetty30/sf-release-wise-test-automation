import { expect, type Locator, type Page } from '@playwright/test';
import { EventListPage } from './event-list.page';
/** Event Format values shown on the public site. */
export type Format = 'In Person' | 'Hybrid' | 'Online';

/**
 * /engage/events: the same public event list as the home page, plus the filter bar (verified 2026-11-12).
 * "Event Format" is a button that opens a checkbox group (In Person, Hybrid, Online).
 */
export class EventsPage extends EventListPage {
  readonly formatFilter: Locator;

  constructor(page: Page) {
    super(page);
    // Named "Event Format", or "Event Format 1" once a value is ticked (count badge).
    this.formatFilter = page.getByRole('button', { name: /^Event Format( \d+)?$/ });
  }

  override async goto(): Promise<void> {
    await this.page.goto('events');
    await expect(this.monthTitle).toHaveText(/^[A-Z][a-z]+ \d{4}$/, { timeout: 60_000 });
  }

  /** The format shown on a card (UEP-188 badge: In Person / Hybrid / Virtual). */
  formatBadge(card: Locator): Locator {
    return card.locator('.se-format-badge');
  }

  /** Expected badge text: the icon's assistive text "Event format" is part of the badge's text, then the value. */
  static badgeText(label: string): RegExp {
    return new RegExp(`^\\s*(Event format)?\\s*${label}\\s*$`);
  }

  async filterByFormat(format: Format): Promise<void> {
    await this.formatFilter.click();
    await this.page.getByRole('group', { name: 'Event Format' }).getByRole('checkbox', { name: format, exact: true }).check();
    await this.formatFilter.click();
  }
}

/** events/detail?instanceId=… — "Location type" term/definition in the details list. */
export class EventDetailPage {
  constructor(readonly page: Page) {}

  async open(instanceId: string): Promise<void> {
    await this.page.goto(`events/detail?instanceId=${instanceId}`);
    await expect(this.page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible({ timeout: 90_000 });
  }

  /** The definition paired with the "Location type" term (the innermost container holding both). */
  locationType(): Locator {
    const term = this.page.getByRole('term').filter({ hasText: /^\s*Location type\s*$/ });
    return this.page.getByRole('main').locator('div').filter({ has: term }).last().getByRole('definition');
  }
}
