/**
 * UEP-2705 / UEP-1308 / UEP-1309 / UEP-1305 — custom questions on the registration and guest steps of the public
 * Engage registration, as the logged-out site user, on the R.6.0 QA event (free, guests on).
 * Automates the UI cases in the four R.6.0 sheets in UEP_Summit_R.6.0/test-cases.
 *
 * Two parts:
 *  1. "Journey" (serial): one registration through Your Information → Back → Guests (two guests) → Complete. Each step
 *     only asserts what it needs to carry on, and records what it saw (page state, then the saved registration and
 *     guest records) in test-results/r6q-observations.json.
 *  2. One independent test per test case, asserting on those observations. A failing case (a defect) never stops
 *     the others.
 *
 * Expected to fail until fixed (defects found 2026-11-16):
 *  - UEP-2705-TC-007: text questions with no Text Limit show "Limit reached. You can only use null characters in this field."
 *  - UEP-1305-TC-015: after Back, a saved Date answer reloads as "1990-01-15 00:00:00" and the date field refuses it.
 * Registrations are deleted after the journey unless KEEP_TEST_DATA=1.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { skipUnlessFixtures } from './org';
import { QuestionsApi, newEmail } from './questions.api';
import { QuestionsWizard } from './questions.page';
import {
  GUEST_STEP_LABELS, ORG, Q, QUESTIONS_ANSWERS as A, QUESTIONS_GUESTS as GUESTS, QUESTIONS_TEXT as TEXT, REGISTRANT_STEP_ORDER,
} from './test-data';

skipUnlessFixtures('questionsEventId', 'questionsInstanceId');

type Obs = Record<string, unknown>;
/** Per org, so a UEPTest and an SPTest run never read each other's observations. */
const OBS_FILE = path.join(process.cwd(), 'test-results', `r6q-observations-${ORG.key}.json`);

function record(key: string, value: unknown): void {
  const all: Obs = existsSync(OBS_FILE) ? JSON.parse(readFileSync(OBS_FILE, 'utf8')) : {};
  all[key] = value;
  mkdirSync(path.dirname(OBS_FILE), { recursive: true });
  writeFileSync(OBS_FILE, JSON.stringify(all, null, 2));
}

function observed<T = unknown>(key: string): T {
  const all: Obs = existsSync(OBS_FILE) ? JSON.parse(readFileSync(OBS_FILE, 'utf8')) : {};
  test.skip(!(key in all), `Not observed: the journey step that records "${key}" did not run`);
  return all[key] as T;
}

const visible = (l: Locator) => l.first().isVisible();

// =============================================================================================
// 1. Journey
// =============================================================================================
test.describe.serial('R6.0 questions — registration journey', () => {
  test.describe.configure({ timeout: 180_000 });

  let api: QuestionsApi;
  let page: Page;
  let w: QuestionsWizard;
  const email = newEmail('reg');
  const reg = () => w.registrantStep;

  test.beforeAll(async ({ browser }) => {
    if (existsSync(OBS_FILE)) writeFileSync(OBS_FILE, '{}');
    api = await QuestionsApi.connect();
    api.track(email);
    const context = await browser.newContext({ baseURL: test.info().project.use.baseURL });
    page = await context.newPage();
    w = new QuestionsWizard(page);
    await w.open();
    await w.fillRegistrant(email);
  });

  test.afterAll(async () => {
    await page?.context().close();
    await api?.cleanup();
    await api?.dispose();
  });

  test('Journey 1: registration step as it first loads', async () => {
    await expect(w.label(reg(), Q.dining.label)).toBeVisible();
    const shown: { label: string; visible: boolean; y: number }[] = [];
    for (const label of REGISTRANT_STEP_ORDER) {
      const l = w.label(reg(), label).first();
      shown.push({ label, visible: await l.isVisible(), y: (await l.boundingBox())?.y ?? -1 });
    }
    record('registrantStep', shown);
    record('notShown', Object.fromEntries(await Promise.all(
      [Q.guestNotes, Q.nut, Q.nutDetails, Q.hiddenDefault, Q.hiddenNoDefault].map(async (q) => [q.label, await w.label(reg(), q.label).count()]),
    )));
    record('inputs', {
      picklist: await w.combobox(reg(), Q.dining).isVisible(),
      checkbox: await w.checkbox(reg(), Q.tour).isVisible(),
      textAreaTag: await w.textbox(reg(), Q.accommodation).evaluate((el) => el.tagName),
      textboxType: await w.textbox(reg(), Q.emergencyName).getAttribute('type'),
      phoneType: await w.textbox(reg(), Q.emergencyPhone).getAttribute('type'),
      datePicker: await reg().getByRole('button', { name: `Select a date for ${Q.dob.label}` }).isVisible(),
    });
    record('options', {
      dining: await w.options(reg(), Q.dining),
      shirt: await w.options(reg(), Q.shirt),
      gender: await w.options(reg(), Q.gender),
    });
    record('display', {
      instructions: await reg().getByText(TEXT.instructions).isVisible(),
      helpButton: await reg().getByRole('button', { name: `${Q.dining.label} Help Info` }).isVisible(),
      halfWidth: await page.locator('.se-form-col_half').filter({ has: page.getByRole('combobox', { name: Q.dining.label, exact: true }) }).count(),
      thirdWidth: await page.locator('.se-form-col_third').filter({ has: page.getByRole('textbox', { name: Q.emergencyPhone.label, exact: true }) }).count(),
    });
  });

  test('Journey 2: Next with required questions blank, and a malformed email', async () => {
    await w.textbox(reg(), Q.otherEmail).fill('not-an-email');
    await w.next.click();
    await expect(w.message(reg(), Q.dining, TEXT.pleaseAnswer)).toBeVisible({ timeout: 30_000 });
    record('requiredBlock', {
      diningMessage: await visible(w.message(reg(), Q.dining, TEXT.pleaseAnswer)),
      emergencyMessage: await visible(w.message(reg(), Q.emergencyName, TEXT.pleaseAnswer)),
      emailMessage: await visible(w.message(reg(), Q.otherEmail, TEXT.invalidEmail)),
      movedOn: await w.guestsHeading.isVisible(),
    });
    await w.textbox(reg(), Q.otherEmail).fill('');
  });

  test('Journey 3: show-when and required-when on the registration step', async () => {
    const show: Obs = { nutAtStart: await w.checkbox(reg(), Q.nut).count() };
    await w.choose(reg(), Q.dining, 'No');
    show.nutWhenNo = await w.checkbox(reg(), Q.nut).count();
    await w.choose(reg(), Q.dining, 'Yes');
    show.nutWhenYes = await w.checkbox(reg(), Q.nut).isVisible();
    await w.setChecked(reg(), Q.nut, true);
    show.detailsWhenChecked = await w.textbox(reg(), Q.nutDetails).isVisible();
    show.detailsRequired = await w.isRequired(w.textbox(reg(), Q.nutDetails));
    await w.choose(reg(), Q.dining, 'No');
    show.nutAfterNo = await w.checkbox(reg(), Q.nut).count();
    show.detailsAfterNo = await w.textbox(reg(), Q.nutDetails).count();
    record('showWhen', show);

    const accommodation = w.textbox(reg(), Q.accommodation);
    const req: Obs = { tourUnticked: await w.isRequired(accommodation) };
    await w.setChecked(reg(), Q.tour, true);
    req.tourTicked = await w.isRequired(accommodation);
    await w.setChecked(reg(), Q.tour, false);
    req.tourUntickedAgain = await w.isRequired(accommodation);
    record('requiredWhen', req);
  });

  test('Journey 4: answer everything (hide an answered chain again) and save', async () => {
    await w.textbox(reg(), Q.emergencyName).fill(A.emergencyName);
    await w.textbox(reg(), Q.accommodation).fill(A.accommodation);
    record('bogusLimitOnRegistrationStep', await w.bogusLimitMessage(reg()).count());

    await w.choose(reg(), Q.dining, 'Yes');
    await w.setChecked(reg(), Q.nut, true);
    await w.textbox(reg(), Q.nutDetails).fill(A.nutDetailsTemporary);
    await w.choose(reg(), Q.dining, 'No');
    await w.textbox(reg(), Q.emergencyPhone).fill(A.emergencyPhone);
    await w.setChecked(reg(), Q.tour, true);
    await w.textbox(reg(), Q.dob).fill(A.dobTyped);
    await w.textbox(reg(), Q.otherEmail).fill(A.otherEmail);
    await w.choose(reg(), Q.shirt, A.shirt);
    await w.choose(reg(), Q.gender, A.gender);
    await w.textbox(reg(), Q.years).fill(A.yearsTyped);
    await w.advanceTo(w.guestsHeading);
    record('registrantSaved', await api.host(email));
  });

  test('Journey 5: Back to Your Information and on again', async () => {
    await w.back.click();
    await expect(w.textbox(reg(), Q.emergencyName)).toHaveValue(A.emergencyName, { timeout: 60_000 });
    const back: Obs = {
      emergencyName: await w.textbox(reg(), Q.emergencyName).inputValue(),
      dining: (await w.combobox(reg(), Q.dining).innerText()).trim(),
      tour: await w.checkbox(reg(), Q.tour).isChecked(),
      dob: await w.textbox(reg(), Q.dob).inputValue(),
    };
    await w.next.click();
    back.movedOnUnchanged = await w.guestsHeading.waitFor({ timeout: 30_000 }).then(() => true, () => false);
    record('backAgain', back);
    if (!back.movedOnUnchanged) {
      await w.textbox(reg(), Q.dob).fill(A.dobTyped); // date defect: re-enter to carry on
      await w.advanceTo(w.guestsHeading);
    }
  });

  test('Journey 6: Guests step with two guests', async () => {
    await w.chooseGuestCount(2);
    const cards: Obs[] = [];
    for (const n of [1, 2]) {
      const card = w.guestCard(n);
      cards.push({
        shown: Object.fromEntries(await Promise.all(GUEST_STEP_LABELS.map(async (l) => [l, await visible(w.label(card, l))]))),
        registrantOnly: Object.fromEntries(await Promise.all(
          [Q.dob, Q.otherEmail, Q.shirt, Q.gender, Q.years].map(async (q) => [q.label, await w.label(card, q.label).count()]),
        )),
        instructions: await visible(card.getByText(TEXT.instructions)),
        helpButton: await visible(card.getByRole('button', { name: `${Q.dining.label} Help Info` })),
      });
    }
    record('guestCards', cards);

    const [g1, g2] = [w.guestCard(1), w.guestCard(2)];
    for (const [i, g] of [g1, g2].entries()) {
      await g.getByRole('textbox', { name: 'First name', exact: true }).fill(GUESTS[i].first);
      await g.getByRole('textbox', { name: 'Last name', exact: true }).fill(GUESTS[i].last);
      await w.textbox(g, Q.guestNotes).fill(A.guestNotes(GUESTS[i].first));
    }
    await w.choose(g1, Q.dining, 'No');
    await w.choose(g2, Q.dining, 'Yes');
    record('guestShowWhen', { g1Nut: await w.checkbox(g1, Q.nut).count(), g2Nut: await w.checkbox(g2, Q.nut).isVisible() });
    await w.setChecked(g2, Q.nut, true);
    await w.textbox(g2, Q.nutDetails).fill(A.guestNutDetails);
    record('bogusLimitOnGuestStep', await w.bogusLimitMessage(page.getByRole('main')).count());

    await w.textbox(g1, Q.emergencyName).fill(A.guestEmergencyNames[0]);
    await w.next.click();
    await expect(w.message(g2, Q.emergencyName, TEXT.pleaseAnswer)).toBeVisible({ timeout: 30_000 });
    record('guestRequired', {
      g2Message: await visible(w.message(g2, Q.emergencyName, TEXT.pleaseAnswer)),
      g1Messages: await g1.getByText(TEXT.pleaseAnswer).count(),
      stayed: await w.guestCard(1).isVisible(),
      namesGuest: await visible(page.getByText(/Guest 2: Emergency Contact Name/)),
    });
  });

  test('Journey 7: complete the registration', async () => {
    await w.textbox(w.guestCard(2), Q.emergencyName).fill(A.guestEmergencyNames[1]);
    await w.complete(1 + GUESTS.length);
    const host = await api.host(email);
    record('hostStatus', host.Status__c);
    record('guestsSaved', await api.guests(host.Id));
  });
});

// =============================================================================================
// 2. Test cases (each asserts on the journey's observations)
// =============================================================================================
test.describe('R6.0 questions — registration and guest steps', () => {
  const field = (rec: Obs, q: { field: string }) => rec[q.field];
  const guest = (first: string) => observed<Obs[]>('guestsSaved').find((g) => g.Registrant_First_Name__c === first)!;

  test('UEP-2705-TC-001 / UEP-1309-TC-002 Registration step shows the registrant and "both" questions, in Display Order', () => {
    const shown = observed<{ label: string; visible: boolean; y: number }[]>('registrantStep');
    for (const s of shown) expect(s.visible, s.label).toBe(true);
    expect(shown.map((s) => s.y), 'top to bottom in Display Order').toEqual([...shown.map((s) => s.y)].sort((a, b) => a - b));
    expect(observed('notShown'), 'guests-only, controlled and hidden questions not shown').toEqual({
      [Q.guestNotes.label]: 0, [Q.nut.label]: 0, [Q.nutDetails.label]: 0, [Q.hiddenDefault.label]: 0, [Q.hiddenNoDefault.label]: 0,
    });
  });

  test('UEP-2705-TC-002 Every question type shows as its matching input', () => {
    expect(observed('inputs')).toEqual({
      picklist: true, checkbox: true, textAreaTag: 'TEXTAREA', textboxType: 'text', phoneType: 'tel', datePicker: true,
    });
    expect(observed<Obs>('requiredBlock').emailMessage, 'Email validates its format').toBe(true);
  });

  test('UEP-2705-TC-003 Instructions, help text and width set on a question show', () => {
    expect(observed('display')).toEqual({ instructions: true, helpButton: true, halfWidth: 1, thirdWidth: 1 });
  });

  test('UEP-2705-TC-004 A required question blocks Next, with a message on the question', () => {
    const r = observed<Obs>('requiredBlock');
    expect(r.diningMessage, 'Dining Needs').toBe(true);
    expect(r.emergencyMessage, 'Emergency Contact Name').toBe(true);
    expect(r.movedOn, 'moved on to Guests').toBe(false);
  });

  test('UEP-2705-TC-005 Picklist questions show their options, typed in or from an existing field', () => {
    expect(observed('options')).toEqual(A.options);
  });

  test('UEP-2705-TC-006 / UEP-1309-TC-003 Guests step shows "guests only" and "both" questions, one copy per guest', () => {
    const cards = observed<{ shown: Obs; registrantOnly: Obs; instructions: boolean; helpButton: boolean }[]>('guestCards');
    expect(cards).toHaveLength(2);
    for (const [i, c] of cards.entries()) {
      for (const l of GUEST_STEP_LABELS) expect(c.shown[l], `Guest ${i + 1}: ${l}`).toBe(true);
      for (const [l, n] of Object.entries(c.registrantOnly)) expect(n, `Guest ${i + 1}: registrant-only ${l}`).toBe(0);
      expect(c.instructions, `Guest ${i + 1}: instructions`).toBe(true);
      expect(c.helpButton, `Guest ${i + 1}: help text`).toBe(true);
    }
  });

  test('UEP-2705-TC-007 Text questions without a Text Limit show no "Limit reached" message', () => {
    expect(observed('bogusLimitOnRegistrationStep'), `registration step: "${TEXT.bogusLimit}"`).toBe(0);
    expect(observed('bogusLimitOnGuestStep'), `guest step: "${TEXT.bogusLimit}"`).toBe(0);
  });

  test('UEP-1308-TC-010 Show when: a controlled question shows only for a matching answer, case ignored', () => {
    const s = observed<Obs>('showWhen');
    expect(s.nutAtStart, 'Dining Needs blank').toBe(0);
    expect(s.nutWhenNo, 'Dining Needs = No').toBe(0);
    expect(s.nutWhenYes, 'Dining Needs = Yes (logic "yes")').toBe(true);
  });

  test('UEP-1308-TC-011 Chains work, and hiding a question hides everything it controls', () => {
    const s = observed<Obs>('showWhen');
    expect(s.detailsWhenChecked, 'Nut Allergy Checked shows Details').toBe(true);
    expect(s.detailsRequired, 'Details required while shown').toBe(true);
    expect(s.nutAfterNo, 'Nut Allergy hidden by Dining = No').toBe(0);
    expect(s.detailsAfterNo, 'Details hidden with its controller').toBe(0);
  });

  test('UEP-1308-TC-012 Required when: required only for the listed answer, wherever it sits in the form', () => {
    expect(observed('requiredWhen')).toEqual({ tourUnticked: false, tourTicked: true, tourUntickedAgain: false });
  });

  test('UEP-1308-TC-013 A question hidden by its rule is not required and its answer is cleared on save', () => {
    const r = observed<Obs>('registrantSaved');
    expect(field(r, Q.dining)).toBe('No');
    expect(field(r, Q.nut), 'Nut Allergy').toBe(false);
    expect(field(r, Q.nutDetails), 'Nut Allergy Details').toBeNull();
  });

  test('UEP-1305-TC-011 Registrant answers save as their field type', () => {
    const r = observed<Obs>('registrantSaved');
    expect.soft(field(r, Q.emergencyName), 'Textbox').toBe(A.emergencyName);
    expect.soft(field(r, Q.emergencyPhone), 'Phone').toBe(A.emergencyPhone);
    expect.soft(field(r, Q.tour), 'Checkbox').toBe(true);
    expect.soft(field(r, Q.accommodation), 'Text Area').toBe(A.accommodation);
    expect.soft(field(r, Q.dob), 'Date').toBe(A.dobSaved);
    expect.soft(field(r, Q.otherEmail), 'Email').toBe(A.otherEmail);
    expect.soft(field(r, Q.shirt), 'Picklist into a text field').toBe(A.shirt);
    expect.soft(field(r, Q.gender), 'Picklist from an existing field').toBe(A.gender);
    expect.soft(field(r, Q.years), 'Textbox into a number field').toBe(A.yearsSaved);
  });

  test('UEP-1305-TC-013 A hidden question saves its Default Value', () => {
    expect(field(observed<Obs>('registrantSaved'), Q.hiddenDefault)).toBe(Q.hiddenDefault.defaultValue);
  });

  test('UEP-1305-TC-014 A hidden question with no Default Value leaves its field alone', () => {
    expect(field(observed<Obs>('registrantSaved'), Q.hiddenNoDefault)).toBeNull();
  });

  test('UEP-1305-TC-015 Saved answers come back to the registrant on Back, and can be saved again unchanged', () => {
    const b = observed<Obs>('backAgain');
    expect.soft(b.emergencyName, 'Textbox').toBe(A.emergencyName);
    expect.soft(b.dining, 'Picklist').toContain('No');
    expect.soft(b.tour, 'Checkbox').toBe(true);
    expect.soft(b.dob, 'Date answer as shown').toBe(A.dobTyped);
    expect.soft(b.movedOnUnchanged, 'Next with the reloaded answers goes through').toBe(true);
  });

  test('UEP-1309-TC-004 / UEP-1308-TC-014 Each guest\'s copy follows the show rules on that guest\'s own answers', () => {
    expect(observed('guestShowWhen')).toEqual({ g1Nut: 0, g2Nut: true });
  });

  test('UEP-1309-TC-005 A required question is checked per guest and blocks Next on that guest', () => {
    const r = observed<Obs>('guestRequired');
    expect(r.g2Message, 'message on Guest 2').toBe(true);
    expect(r.g1Messages, 'no message on Guest 1').toBe(0);
    expect(r.stayed, 'still on the Guests step').toBe(true);
    test.info().annotations.push({
      type: 'observation',
      description: `Page message names the guest ("Guest 2: Emergency Contact Name"): ${r.namesGuest}. AC example: "Guest 2: Emergency Contact Name is required".`,
    });
  });

  test('UEP-1309-TC-006 Answers to questions hidden by their rule are not saved for any guest', () => {
    const g1 = guest(GUESTS[0].first);
    expect(field(g1, Q.dining)).toBe('No');
    expect(field(g1, Q.nut), 'Guest 1 Nut Allergy').toBe(false);
    expect(field(g1, Q.nutDetails), 'Guest 1 Nut Allergy Details').toBeNull();
  });

  test('UEP-1309-TC-007 / UEP-1305-TC-012 Guest answers save per guest as their field type when registration completes', () => {
    expect(observed('hostStatus')).toBe('Registered');
    expect(observed<Obs[]>('guestsSaved')).toHaveLength(2);
    const [g1, g2] = [guest(GUESTS[0].first), guest(GUESTS[1].first)];
    expect.soft(field(g1, Q.emergencyName), 'Guest 1 Textbox').toBe(A.guestEmergencyNames[0]);
    expect.soft(field(g1, Q.guestNotes), 'Guest 1 guests-only').toBe(A.guestNotes(GUESTS[0].first));
    expect.soft(field(g2, Q.dining), 'Guest 2 Picklist').toBe('Yes');
    expect.soft(field(g2, Q.nut), 'Guest 2 Checkbox (used to be dropped)').toBe(true);
    expect.soft(field(g2, Q.nutDetails), 'Guest 2 Text Area').toBe(A.guestNutDetails);
    expect.soft(field(g2, Q.emergencyName), 'Guest 2 Textbox').toBe(A.guestEmergencyNames[1]);
    expect.soft(field(g2, Q.guestNotes), 'Guest 2 guests-only').toBe(A.guestNotes(GUESTS[1].first));
    for (const g of [g1, g2]) expect.soft(field(g, Q.dob), 'registrant-only answer not on a guest').toBeNull();
  });
});
