/**
 * UEP-2538 — User able to check in with a cancelled registration (UEP-2538_CheckIn_Status_Rules_Test_Cases.xlsx).
 *
 * Under test (PR #404): SummitEventsCheckInService.checkInEvent / checkInSession refuse a status that isn't on the
 * allowed list; resolveByCode only returns a registration of the selected event; SummitEventsCheckInPage hides the
 * Check in buttons for a blocked status, says why, tags and orders search results, and shows the date; the kiosk view
 * uses the same rule.
 *
 * Data: throwaway registrations, one per status, on Joe's free test event "FY27 | Winter Alumni Receptions"
 * (Networking Evening, Jan 13 2027), under one last-name token per run, created through the API and deleted after the
 * file. Joe's own TEST2538 records are only read (TC-015). The page is opened as the automation user (frontdoor login).
 * Server-side checks call the page's remote actions directly, then read the registration back.
 *
 * Manual in the sheet: the camera QR scan (the code box takes the same value the QR code holds), the Lightning-tab
 * framed view, and the Apex tests (SummitEventsCheckInService_TEST).
 */
import { expect, test } from '@playwright/test';
import { ORG } from '../../common/orgs';
import { CheckIn2538Api, type TestReg } from './checkin-2538.api';
import { CheckInPage } from './checkin-2538.page';
import { UEP2538, type RegStatus } from './test-data-2538';

test.describe.configure({ mode: 'default' });

interface Attendee {
  registrationId: string;
  canCheckIn?: boolean;
  checkedIn?: boolean;
  blockedReason?: string;
  status?: string;
}
interface CheckInResult { success: boolean; message?: string; attendee?: Attendee }

const T = UEP2538.tags;
let api: CheckIn2538Api;
const byStatus = new Map<RegStatus, TestReg>();
let flow: TestReg;          // Registered + session: staff check-in and Undo through the screen
let kioskReg: TestReg;      // Registered: kiosk confirm
let twinStarted: TestReg;   // same person, same date: abandoned at Started ...
let twinRegistered: TestReg; // ... and finished
let doneSession: TestReg;   // Cancelled, its session already checked in

test.beforeAll(async () => {
  test.setTimeout(180_000);
  api = await CheckIn2538Api.connect();
  test.skip(!(await api.resolveTarget()),
    `"${UEP2538.event.name}" with date "${UEP2538.instance.title}" is not in ${ORG.label}: UEP-2538 needs Joe's test event.`);
  for (const s of [...UEP2538.allowed, ...UEP2538.blocked]) {
    byStatus.set(s, await api.createRegistration(s, { session: s === 'Registered' || s === 'Cancelled' }));
  }
  flow = await api.createRegistration('Registered', { lastSuffix: 'Flow', session: true });
  kioskReg = await api.createRegistration('Registered', { lastSuffix: 'Kiosk' });
  const twinEmail = `qa.autotest+uep2538.twin.${Date.now()}@example.com`;
  twinStarted = await api.createRegistration('Started', { first: 'Pat', lastSuffix: 'Twin', email: twinEmail });
  twinRegistered = await api.createRegistration('Registered', { first: 'Pat', lastSuffix: 'Twin', email: twinEmail });
  doneSession = await api.createRegistration('Cancelled', { lastSuffix: 'SessionDone', session: true });
  await api.setSessionCheckedIn(doneSession.sessionId!, true);
});
test.afterAll(async () => {
  await api?.cleanup();
  await api?.dispose();
});

const reg = (s: RegStatus): TestReg => byStatus.get(s)!;

async function staffOnEvent(page: CheckInPage['page'], eventName: string = UEP2538.event.name): Promise<CheckInPage> {
  const p = new CheckInPage(page);
  await p.open();
  await p.selectEvent(eventName);
  return p;
}

async function openCard(p: CheckInPage, r: TestReg): Promise<void> {
  await p.searchFor(api.token);
  const row = p.result(r.name);
  await expect(row).toHaveCount(1, { timeout: 30_000 });
  await row.click();
  await expect(p.card.locator('.c-name')).toHaveText(r.name, { timeout: 30_000 });
}

// ---------------------------------------------------------------------------------------------
// Staff screen: search
// ---------------------------------------------------------------------------------------------
test.describe('UEP-2538 staff search @staff', () => {
  test('UEP-2538-TC-001 Search tags each result once, lists the ones that can be checked in first, and shows the status', async ({ page }) => {
    const p = await staffOnEvent(page);
    await p.searchFor(api.token);
    await expect(p.result(reg('Registered').name)).toHaveCount(1, { timeout: 30_000 });

    const rows = await p.results.evaluateAll((lis) => lis.map((li) => ({
      name: (li.querySelector('.r-name')?.firstChild?.textContent ?? '').trim(),
      tags: [...li.querySelectorAll('.badge')].map((b) => (b.textContent ?? '').trim()),
      subs: [...li.querySelectorAll('.r-sub')].map((s) => (s.textContent ?? '').trim()),
    })));
    const mine = new Map([...byStatus.values()].map((r) => [r.name, r.status]));

    for (const row of rows) expect.soft(row.tags, `${row.name}: exactly one tag`).toHaveLength(1);
    for (const [name, status] of mine) {
      const row = rows.find((r) => r.name === name);
      expect(row, `${name} in the results`).toBeTruthy();
      const allowed = (UEP2538.allowed as readonly string[]).includes(status);
      if (allowed) expect.soft([T.ready, T.done], `${status}: tag "${row!.tags[0]}"`).toContain(row!.tags[0]);
      else expect.soft(row!.tags[0], `${status}: tag`).toBe(T.blocked);
      expect.soft(row!.subs.at(-1), `${status}: status in the line underneath`).toMatch(new RegExp(`·\\s*${status}$`));
    }
    // Every can-check-in row comes before every blocked row.
    const firstBlocked = rows.findIndex((r) => r.tags[0] === T.blocked);
    const lastOk = rows.map((r) => r.tags[0] !== T.blocked).lastIndexOf(true);
    expect(firstBlocked, `order: ${rows.map((r) => `${r.name} [${r.tags[0]}]`).join(' | ')}`).toBeGreaterThan(lastOk);
  });

  test('UEP-2538-TC-002 Each result and the person\'s card show the date name, day and start time', async ({ page }) => {
    const p = await staffOnEvent(page);
    await p.searchFor(api.token);
    await expect(p.result(reg('Registered').name)).toHaveCount(1, { timeout: 30_000 });
    const whenLines = await p.results.evaluateAll((lis) => lis.map((li) => (li.querySelector('.r-sub')?.textContent ?? '').trim()));
    for (const line of whenLines) {
      expect.soft(line).toContain(UEP2538.instance.title);
      expect.soft(line).toMatch(UEP2538.instance.when);
    }
    await p.result(reg('Confirmed').name).click();
    await expect(p.card).toContainText(UEP2538.instance.title);
    await expect(p.card).toContainText(UEP2538.instance.when);
  });

  test('UEP-2538-TC-009 Same person, same date: the finished registration is listed above the one abandoned at Started', async ({ page }) => {
    const p = await staffOnEvent(page);
    await p.searchFor(api.token);
    await expect(p.result(twinRegistered.name)).toHaveCount(2, { timeout: 30_000 });
    const twins = await p.results.evaluateAll((lis, name) => lis
      .filter((li) => (li.querySelector('.r-name')?.firstChild?.textContent ?? '').trim() === name)
      .map((li) => (li.querySelector('.r-sub:last-child')?.textContent ?? '').trim()), twinRegistered.name);
    expect(twins.map((s) => s.split('·').pop()!.trim()), 'twin rows top to bottom').toEqual(['Registered', 'Started']);
  });

  test('UEP-2538-TC-011 Name search only shows registrations for the selected event', async ({ page }) => {
    const p = await staffOnEvent(page, UEP2538.otherEventName);
    await p.searchFor(api.token);
    await expect(p.toast).toHaveText(UEP2538.noMatches, { timeout: 30_000 });
    await expect(p.results).toHaveCount(0);
  });
});

// ---------------------------------------------------------------------------------------------
// Staff screen: blocked registrations
// ---------------------------------------------------------------------------------------------
test.describe('UEP-2538 blocked statuses on the staff screen @staff', () => {
  test('UEP-2538-TC-003 A blocked registration has no Check in button for the event or its sessions and says why', async ({ page }) => {
    const p = await staffOnEvent(page);
    for (const status of UEP2538.blocked) {
      await test.step(status, async () => {
        const r = reg(status);
        await openCard(p, r);
        const reason = p.card.locator('.toast.error');
        await expect(reason).toBeVisible();
        if (status === 'Cancelled') await expect(reason).toHaveText(UEP2538.cancelledReason);
        else await expect(reason).toHaveText(UEP2538.blockedReasonPattern);
        await expect(p.checkInButton(), 'event Check in button').toHaveCount(0);
        await expect(p.undoButton()).toHaveCount(0);
        if (r.sessionId) {
          await expect(p.sessionRow(UEP2538.sessionTitle)).toBeVisible();
          await expect(p.sessionRow(UEP2538.sessionTitle).getByRole('button'), 'session buttons').toHaveCount(0);
        }
        await p.card.getByRole('button', { name: 'Next attendee' }).click();
      });
    }
  });

  test('UEP-2538-TC-004 The server refuses event check-in for every blocked status and nothing is saved', async ({ page }) => {
    const p = await staffOnEvent(page);
    const before = await api.states(UEP2538.blocked.map((s) => reg(s).id));
    for (const status of UEP2538.blocked) {
      const res = await p.remote<CheckInResult>('checkInEvent', reg(status).id, true);
      const refused = !res.status || res.result?.success === false;
      expect.soft(refused, `${status}: checkInEvent refused (${JSON.stringify(res.result ?? res.message)})`).toBe(true);
      const msg = res.result?.message ?? res.message ?? '';
      expect.soft(msg, `${status}: reason`).toMatch(UEP2538.blockedReasonPattern);
    }
    expect(await api.states(UEP2538.blocked.map((s) => reg(s).id)), 'status / check-in time unchanged').toEqual(before);
  });

  test('UEP-2538-TC-005 The server refuses session check-in on a blocked registration', async ({ page }) => {
    const p = await staffOnEvent(page);
    const cancelled = reg('Cancelled');
    const res = await p.remote<CheckInResult>('checkInSession', cancelled.sessionId!, true);
    expect(!res.status || res.result?.success === false, `checkInSession refused (${JSON.stringify(res.result ?? res.message)})`).toBe(true);
    expect((await api.session(cancelled.sessionId!)).Checked_In__c, 'session still not checked in').toBe(false);
  });

  test('UEP-2538-TC-006 A blocked registration keeps Undo on a session that was already checked in', async ({ page }) => {
    const p = await staffOnEvent(page);
    await openCard(p, doneSession);
    const row = p.sessionRow(UEP2538.sessionTitle);
    await expect(row.getByRole('button', { name: 'Undo', exact: true })).toBeVisible();
    await expect(p.checkInButton()).toHaveCount(0);
    await row.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect.poll(async () => (await api.session(doneSession.sessionId!)).Checked_In__c, { timeout: 30_000 }).toBe(false);
    await expect(row.getByRole('button'), 'no Check in offered after Undo').toHaveCount(0);
  });
});

// ---------------------------------------------------------------------------------------------
// Staff screen: allowed registrations
// ---------------------------------------------------------------------------------------------
test.describe('UEP-2538 allowed statuses @staff', () => {
  test('UEP-2538-TC-007 Every allowed status can be checked in, and the check-in can be undone', async ({ page }) => {
    const p = await staffOnEvent(page);
    const seen: string[] = [];
    for (const status of UEP2538.allowed) {
      await test.step(status, async () => {
        const r = reg(status);
        const res = await p.remote<CheckInResult>('checkInEvent', r.id, true);
        expect(res.status && res.result?.success, `${status}: checkInEvent (${JSON.stringify(res.result ?? res.message)})`).toBe(true);
        await expect.poll(async () => (await api.state(r.id)).Check_In_DateTime__c, { timeout: 30_000 }).not.toBeNull();
        const checkedIn = (await api.state(r.id)).Status__c;
        const undo = await p.remote<CheckInResult>('checkInEvent', r.id, false);
        expect(undo.status && undo.result?.success, `${status}: undo (${JSON.stringify(undo.result ?? undo.message)})`).toBe(true);
        const after = await api.state(r.id);
        expect.soft(after.Check_In_DateTime__c, `${status}: check-in time cleared`).toBeNull();
        seen.push(`${status} → check in → ${checkedIn} → undo → ${after.Status__c}`);
      });
    }
    // Observation (not in the AC): Undo sets the status to Registered whatever it was before check-in.
    test.info().annotations.push({ type: 'observation', description: seen.join('; ') });
  });

  test('UEP-2538-TC-008 Staff check in a Registered person and their session, then Undo both', async ({ page }) => {
    const p = await staffOnEvent(page);
    await openCard(p, flow);
    await expect(p.card.locator('.toast.error')).toHaveCount(0);
    await p.checkInButton().click();
    await expect(p.undoButton()).toBeVisible({ timeout: 30_000 });
    await expect.poll(async () => (await api.state(flow.id)).Check_In_DateTime__c, { timeout: 30_000 }).not.toBeNull();

    const row = p.sessionRow(UEP2538.sessionTitle);
    await row.getByRole('button', { name: 'Check in', exact: true }).click();
    await expect(row.getByRole('button', { name: 'Undo', exact: true })).toBeVisible({ timeout: 30_000 });
    expect((await api.session(flow.sessionId!)).Checked_In__c).toBe(true);

    await row.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(row.getByRole('button', { name: 'Check in', exact: true })).toBeVisible({ timeout: 30_000 });
    await p.undoButton().click();
    await expect(p.checkInButton()).toBeVisible({ timeout: 30_000 });
    const after = await api.state(flow.id);
    expect(after.Check_In_DateTime__c, 'check-in time cleared').toBeNull();
    expect(after.Status__c, 'status back to Registered').toBe('Registered');
    expect((await api.session(flow.sessionId!)).Checked_In__c).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------
// Wrong-event ticket
// ---------------------------------------------------------------------------------------------
test('UEP-2538-TC-010 A ticket for a different event does not pull the person up and names their event @staff', async ({ page }) => {
  const p = await staffOnEvent(page, UEP2538.otherEventName);
  await p.enterCode(reg('Registered').id);
  await expect(p.toast).toContainText(UEP2538.wrongEvent, { timeout: 30_000 });
  await expect(p.toast).toContainText(UEP2538.event.shortName);
  await expect(p.card).toBeHidden();
});

// ---------------------------------------------------------------------------------------------
// Kiosk
// ---------------------------------------------------------------------------------------------
test.describe('UEP-2538 kiosk @kiosk', () => {
  async function kioskOnEvent(page: CheckInPage['page'], eventName: string = UEP2538.event.name): Promise<CheckInPage> {
    const p = new CheckInPage(page);
    await p.open(true);
    await p.selectEvent(eventName);
    return p;
  }

  test('UEP-2538-TC-012 Kiosk: a blocked registration shows the reason, asks for a staff member, and nothing is checked in', async ({ page }) => {
    const p = await kioskOnEvent(page);
    for (const status of ['Cancelled', 'Started'] as const) {
      await test.step(status, async () => {
        const r = reg(status);
        const before = await api.state(r.id);
        await p.enterCode(r.id);
        await expect(p.card.locator('.c-name')).toHaveText(r.name, { timeout: 30_000 });
        const reason = p.card.locator('.toast.error');
        await expect(reason).toContainText(UEP2538.kioskSeeStaff);
        await expect(reason).toHaveText(status === 'Cancelled' ? `${UEP2538.cancelledReason} ${UEP2538.kioskSeeStaff}` : UEP2538.blockedReasonPattern);
        await expect(p.card.getByRole('button', { name: 'Confirm check-in' })).toHaveCount(0);
        expect(await api.state(r.id)).toEqual(before);
        await p.card.getByRole('button', { name: 'Done' }).click();
      });
    }
  });

  test('UEP-2538-TC-013 Kiosk: an allowed registration can confirm check-in', async ({ page }) => {
    const p = await kioskOnEvent(page);
    await p.enterCode(kioskReg.id);
    const confirm = p.card.getByRole('button', { name: 'Confirm check-in' });
    await expect(confirm).toBeVisible({ timeout: 30_000 });
    await confirm.click();
    await expect(p.card).toContainText('You\'re checked in!', { timeout: 30_000 });
    await expect.poll(async () => (await api.state(kioskReg.id)).Check_In_DateTime__c, { timeout: 30_000 }).not.toBeNull();
  });

  test('UEP-2538-TC-014 Kiosk: a ticket for a different event says so and names the event', async ({ page }) => {
    const p = await kioskOnEvent(page, UEP2538.otherEventName);
    await p.enterCode(reg('Registered').id);
    await expect(p.toast).toContainText(UEP2538.wrongEvent, { timeout: 30_000 });
    await expect(p.toast).toContainText(UEP2538.event.shortName);
    await expect(p.toast).toContainText(UEP2538.kioskSeeStaff);
    await expect(p.card.getByRole('button', { name: 'Confirm check-in' })).toHaveCount(0);
  });
});

// ---------------------------------------------------------------------------------------------
// Joe's UEPTest records (read only)
// ---------------------------------------------------------------------------------------------
test('UEP-2538-TC-015 Joe\'s TEST2538 records: Rita and Nora ready first, Cara and Sam not available @staff', async ({ page }) => {
  const joeIds = await api.joeIds();
  test.skip(joeIds.length !== UEP2538.joe.ready.length + UEP2538.joe.blocked.length,
    `Joe's TEST2538 registrations are not in ${ORG.label}.`);
  const before = await api.states(joeIds);
  const p = await staffOnEvent(page);
  await p.searchFor(UEP2538.joe.search);
  await expect(p.results).toHaveCount(4, { timeout: 30_000 });
  const rows = await p.results.evaluateAll((lis) => lis.map((li) => ({
    name: (li.querySelector('.r-name')?.firstChild?.textContent ?? '').trim(),
    tag: (li.querySelector('.badge')?.textContent ?? '').trim(),
  })));
  expect(rows.slice(0, 2).map((r) => r.name).sort()).toEqual([...UEP2538.joe.ready].sort());
  expect(rows.slice(2).map((r) => r.name).sort()).toEqual([...UEP2538.joe.blocked].sort());
  for (const r of rows.slice(0, 2)) expect.soft(r.tag, r.name).toBe(T.ready);
  for (const r of rows.slice(2)) expect.soft(r.tag, r.name).toBe(T.blocked);
  expect(await api.states(joeIds), 'Joe\'s records unchanged').toEqual(before);
});
