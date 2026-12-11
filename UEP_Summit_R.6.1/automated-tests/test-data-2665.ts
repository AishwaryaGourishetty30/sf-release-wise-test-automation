/**
 * UEP-2665 — Event Closed state for External (Encompass) events. AC from Jira (Joe, 11-25), read 2026-12-01.
 *
 * An external event's date is Closed (list / calendar card grayed with the Closed badge and no link; details page
 * Closed badge + 'Registration for this date is closed.'; feed eventClosed = true) when:
 *   - Keep Registration Open During Event is off and the date's start date/time has passed (date's time zone);
 *   - Keep Registration Open During Event is on and the date's end date/time has passed;
 *   - Close Event Days Before = N and the date starts within N days;
 *   - the date or the event isn't Active.
 * Capacity never closes an external event. Our own (non-external) events work as before.
 */

/** Instance time zone for every throwaway date; times are stored as wall-clock time in this zone. */
export const TZ = { picklist: 'Eastern Daylight Time (America/New_York)', iana: 'America/New_York' } as const;

export const EXTERNAL_LINK = 'https://www.bu.edu/alumni/events/';

export const UI = {
  closedReason: 'Registration for this date is closed.',
  closedBadge: 'Closed',
  register: 'Register',
} as const;

export type Rule = 'standard' | 'keepOpen' | 'daysBefore' | 'inactiveEvent' | 'internal';

/**
 * One throwaway date per case. Offsets are hours from now (start, end) in TZ wall-clock time.
 * `expect` is the state the AC gives; `inFeed` false when the feed leaves the date out (it only lists Active
 * events and dates).
 */
export interface DateCase {
  key: string;
  event: Rule;
  label: string;
  startH: number;
  endH: number;
  capacity: number | null;
  active?: string;
  expect: 'open' | 'closed';
  inFeed: boolean;
  ac: string;
}

export const DAYS_BEFORE = 3;

export const CASES: readonly DateCase[] = [
  { key: 'A1', event: 'standard', label: 'started earlier today', startH: -2, endH: 48, capacity: null, expect: 'closed', inFeed: true,
    ac: 'Keep open off and the start has passed' },
  { key: 'A2', event: 'standard', label: 'starts in 10 days', startH: 240, endH: 242, capacity: null, expect: 'open', inFeed: true,
    ac: 'Open external date (no capacity set)' },
  { key: 'A3', event: 'standard', label: 'full capacity', startH: 264, endH: 266, capacity: 0, expect: 'open', inFeed: true,
    ac: 'Capacity never closes an external event (full)' },
  { key: 'A4', event: 'standard', label: 'date not active', startH: 288, endH: 290, capacity: null, active: 'Draft', expect: 'closed', inFeed: false,
    ac: "The date isn't Active" },
  { key: 'B1', event: 'keepOpen', label: 'keep open running', startH: -2, endH: 72, capacity: null, expect: 'open', inFeed: true,
    ac: 'Keep open on, started, end not passed' },
  { key: 'B2', event: 'keepOpen', label: 'keep open ended', startH: -2, endH: -0.25, capacity: null, expect: 'closed', inFeed: true,
    ac: 'Keep open on and the end has passed' },
  { key: 'C1', event: 'daysBefore', label: 'starts in 2 days', startH: 48, endH: 50, capacity: null, expect: 'closed', inFeed: true,
    ac: `Close Event Days Before = ${DAYS_BEFORE}, starts within ${DAYS_BEFORE} days` },
  { key: 'C2', event: 'daysBefore', label: 'starts in 10 days', startH: 240, endH: 242, capacity: null, expect: 'open', inFeed: true,
    ac: `Close Event Days Before = ${DAYS_BEFORE}, starts later than ${DAYS_BEFORE} days` },
  { key: 'D1', event: 'inactiveEvent', label: 'event not active', startH: 240, endH: 242, capacity: null, expect: 'closed', inFeed: false,
    ac: "The event isn't Active" },
  { key: 'N1', event: 'internal', label: 'own event open', startH: 240, endH: 242, capacity: 50, expect: 'open', inFeed: true,
    ac: 'Own event: unchanged (open)' },
  { key: 'N2', event: 'internal', label: 'own event full', startH: 264, endH: 266, capacity: 0, expect: 'closed', inFeed: true,
    ac: 'Own event: unchanged (full capacity still closes it)' },
];

/** Event-level settings per rule (applied on top of the cloned basic template event). */
export const EVENT_FIELDS: Record<Rule, Record<string, unknown>> = {
  standard: { zBU_External_Event__c: true, zBU_External_Event_Registration_Link__c: EXTERNAL_LINK, Keep_Registration_Open_During_Event__c: false, Close_Event_Days_Before__c: 0 },
  keepOpen: { zBU_External_Event__c: true, zBU_External_Event_Registration_Link__c: EXTERNAL_LINK, Keep_Registration_Open_During_Event__c: true, Close_Event_Days_Before__c: 0 },
  daysBefore: { zBU_External_Event__c: true, zBU_External_Event_Registration_Link__c: EXTERNAL_LINK, Keep_Registration_Open_During_Event__c: false, Close_Event_Days_Before__c: DAYS_BEFORE },
  inactiveEvent: { zBU_External_Event__c: true, zBU_External_Event_Registration_Link__c: EXTERNAL_LINK, Keep_Registration_Open_During_Event__c: false, Close_Event_Days_Before__c: 0, Event_Status__c: 'Draft' },
  internal: { zBU_External_Event__c: false, zBU_External_Event_Registration_Link__c: null, Keep_Registration_Open_During_Event__c: false, Close_Event_Days_Before__c: 0 },
};
