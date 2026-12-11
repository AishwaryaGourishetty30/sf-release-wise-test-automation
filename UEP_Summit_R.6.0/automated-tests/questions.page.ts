import { expect, type Locator, type Page } from '@playwright/test';
import { enterStripeTestCard } from './checkout.page';
import { fixture } from './org';
import { QUESTIONS_EVENT_STANDARD as STANDARD, QUESTIONS_REGISTRANT as REGISTRANT, QUESTIONS_TEXT as TEXT, type Q } from './test-data';

type QuestionDef = (typeof Q)[keyof typeof Q];

/**
 * Custom questions on the Engage registration wizard (summitEventsQuestionForm), driven as the logged-out site user.
 * Verified 2026-11-16 on the R.6.0 QA event (fixtures.questionsInstanceId): Your Information (registrant questions) → Guests (one copy per guest)
 * → Tickets ("no charge") → Review ("Complete registration") → Confirmation.
 *
 * Every helper takes a scope: the whole page for the registration step, or one guest's card on the Guests step.
 */
export class QuestionsWizard {
  readonly next: Locator;
  readonly back: Locator;
  readonly guestsHeading: Locator;

  constructor(readonly page: Page) {
    // "Next" on the question steps, "Next »" on Tickets.
    this.next = page.getByRole('button', { name: /^Next( »)?$/ });
    this.back = page.getByRole('button', { name: 'Back', exact: true });
    this.guestsHeading = page.getByRole('heading', { level: 2, name: 'Guest Registration' });
  }

  /**
   * The registrant's custom questions (the question form on Your Information). Scoped to the form, not the whole page,
   * because the event may also ask standard fields with the same names (Date of Birth, Gender).
   */
  get registrantStep(): Locator {
    return this.page.locator('c-summit-events-question-form').first();
  }

  /** The card of guest n (1-based) on the Guests step. */
  guestCard(n: number): Locator {
    return this.page.locator('div')
      .filter({ has: this.page.getByRole('heading', { level: 4, name: `Guest ${n}`, exact: true }) })
      .filter({ has: this.page.getByRole('textbox', { name: 'First name', exact: true }) })
      .last();
  }

  async open(): Promise<void> {
    await this.page.goto(`events/register?instanceId=${fixture('questionsInstanceId')}`);
    await expect(this.page.getByRole('textbox', { name: 'First Name', exact: true })).toBeVisible({ timeout: 90_000 });
  }

  async fillRegistrant(email: string): Promise<void> {
    await this.page.getByRole('textbox', { name: 'First Name', exact: true }).fill(REGISTRANT.first);
    await this.page.getByRole('textbox', { name: 'Last Name', exact: true }).fill(REGISTRANT.last);
    await this.page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
    // Required standard fields the event may ask (not custom questions): answer them when shown.
    for (const field of STANDARD.requiredText) {
      const input = this.page.getByRole('textbox', { name: field.label, exact: true });
      if (await input.count()) await input.fill(field.answer);
    }
  }

  /** The input of a question: textbox / combobox / checkbox, matched by its label. */
  textbox(scope: Locator, q: QuestionDef): Locator {
    return scope.getByRole('textbox', { name: q.label, exact: true });
  }

  combobox(scope: Locator, q: QuestionDef): Locator {
    return scope.getByRole('combobox', { name: q.label, exact: true });
  }

  checkbox(scope: Locator, q: QuestionDef): Locator {
    return scope.getByRole('checkbox', { name: q.label, exact: true });
  }

  /** A question's label text; required questions render it as "*Label". */
  label(scope: Locator, text: string): Locator {
    return scope.getByText(new RegExp(`^\\*?\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
  }

  /** The block holding one question's label, input and messages. */
  block(scope: Locator, q: QuestionDef): Locator {
    return scope.locator('div')
      .filter({ has: this.page.getByText(new RegExp(`^\\*?\\s*${q.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)) })
      .filter({ has: this.page.locator('input, textarea, button[role=combobox]') })
      .last();
  }

  /** A validation message shown for one question (it sits next to the input, not inside the input's block). */
  message(scope: Locator, q: QuestionDef, text: string): Locator {
    return scope.locator('div')
      .filter({ has: this.page.getByText(new RegExp(`^\\*?\\s*${q.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)) })
      .filter({ hasText: text })
      .last();
  }

  async choose(scope: Locator, q: QuestionDef, option: string): Promise<void> {
    await this.combobox(scope, q).click();
    await this.page.getByRole('option', { name: option, exact: true }).filter({ visible: true }).click();
    await expect(this.combobox(scope, q)).toContainText(option);
  }

  async options(scope: Locator, q: QuestionDef): Promise<string[]> {
    const opts = this.page.getByRole('option').filter({ visible: true });
    // A click while the previous dropdown is still closing is ignored: click until the list opens.
    await expect(async () => {
      if (!(await opts.first().isVisible())) await this.combobox(scope, q).click();
      await expect(opts.first()).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 30_000 });
    const names = (await opts.allInnerTexts()).map((t) => t.trim()).filter((t) => t && t !== 'Select...');
    await this.page.keyboard.press('Escape');
    return names;
  }

  /** Lightning checkboxes are covered by their styled box: clicking the <label> element toggles them. */
  async setChecked(scope: Locator, q: QuestionDef, checked: boolean): Promise<void> {
    const box = this.checkbox(scope, q);
    const label = scope.locator('label').filter({ hasText: new RegExp(`^${q.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) });
    await expect(async () => {
      if ((await box.isChecked()) !== checked) await label.click();
      await expect(box).toBeChecked({ checked, timeout: 3_000 });
    }).toPass({ timeout: 30_000 });
  }

  /** Whether the input is marked required right now (the page sets required on the native input). */
  async isRequired(input: Locator): Promise<boolean> {
    return input.evaluate((el) => (el as HTMLInputElement).required === true || el.getAttribute('aria-required') === 'true');
  }

  /** Clicks Next until the expected next step shows; a click made while saving is ignored by the site. */
  async advanceTo(nextStep: Locator, timeout = 120_000): Promise<void> {
    await expect(async () => {
      if (await nextStep.isVisible()) return;
      await this.next.click({ timeout: 20_000 });
      await expect(nextStep).toBeVisible({ timeout: 20_000 });
    }).toPass({ timeout });
  }

  async chooseGuestCount(n: number): Promise<void> {
    await this.page.getByRole('combobox', { name: 'Number of Guests' }).click();
    await this.page.getByRole('option', { name: String(n), exact: true }).click();
    await expect(this.guestCard(n)).toBeVisible();
  }

  /**
   * From the Guests step to Confirmation. Works on a free event ("no charge" → Complete registration) and on a
   * ticketed one (one ticket per person, then Billing with the Stripe test card → Review → Pay): the UEPTest
   * questions event has had a $129 ticket since 2026-11-17.
   */
  async complete(partySize: number): Promise<void> {
    const free = this.page.getByText(TEXT.noCharge);
    const tickets = this.page.getByText('SELECT TICKETS');
    await this.advanceTo(free.or(tickets).first());

    if (await tickets.isVisible()) {
      // Tickets must match the party size; the first ticket type on the event is used for everyone.
      const row = this.page.locator('div').filter({ has: this.page.getByRole('spinbutton', { name: 'Quantity' }) }).last();
      const qty = row.getByRole('spinbutton', { name: 'Quantity' });
      await expect(async () => {
        const now = Number(await qty.inputValue());
        if (now < partySize) await row.getByRole('button', { name: 'Increase quantity' }).click();
        if (now > partySize) await row.getByRole('button', { name: 'Decrease quantity' }).click();
        await expect(qty).toHaveValue(String(partySize), { timeout: 2_000 });
      }).toPass({ timeout: 60_000 });
      await this.advanceTo(this.page.getByRole('heading', { name: 'Payment Due' }));
      await enterStripeTestCard(this.page);
      await this.page.getByRole('button', { name: 'Continue to Review' }).click();
      const pay = this.page.getByRole('button', { name: /^Pay \$/ });
      await expect(pay).toBeVisible({ timeout: 60_000 });
      await pay.click();
    } else {
      const complete = this.page.getByRole('button', { name: 'Complete registration' });
      await this.advanceTo(complete);
      await complete.click();
    }
    await expect(this.page.getByText('Registration Confirmed!')).toBeVisible({ timeout: 120_000 });
  }

  bogusLimitMessage(scope: Locator): Locator {
    return scope.getByText(TEXT.bogusLimit);
  }
}
