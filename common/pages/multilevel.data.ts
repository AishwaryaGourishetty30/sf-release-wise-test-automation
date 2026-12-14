/**
 * Multi-level QA fixture event in UEPTest (R.6.0 fixture multiLevelEventId), created 2026-11-10 with UEP_Summit_R.6.0/automated-tests/create-multilevel-event.mjs.
 * It is a long-lived fixture: the suite only adds registrations and deletes them again.
 */
export const EVENT_ID = process.env.R6_MULTILEVEL_EVENT_ID ?? 'a3WVZ000001UF972AG';

export const REGISTRATION_PATH = `events/multi-level-event-registration?eventId=${EVENT_ID}`;

export interface Level {
  title: string;
  /** Effective Event fee for this instance (event fee or instance override). */
  fee: number;
  capacity: number;
  capacityControl: 'Registrants plus Guests' | 'Individual Registrants';
  eventAllocation: string;
}

export const ADDITIONAL_FEE = 5;
export const ADDITIONAL_ALLOCATION = 'Child Support';
export const GUEST_MAX = 3;

export const LEVELS = {
  L1: { title: 'Level 1 - Morning Keynote', fee: 20, capacity: 50, capacityControl: 'Registrants plus Guests', eventAllocation: 'Scholarship Fund' },
  L2: { title: 'Level 2 - Afternoon Workshop', fee: 10, capacity: 2, capacityControl: 'Registrants plus Guests', eventAllocation: 'Girls Education' },
  L3: { title: 'Level 3 - Evening Reception', fee: 15, capacity: 2, capacityControl: 'Individual Registrants', eventAllocation: 'Scholarship Fund' },
} as const satisfies Record<string, Level>;

export const MESSAGES = {
  notEnoughPlaces: (level: Level) => `${level.title}: Not enough places are left on this date.`,
  nameEachGuest: 'Enter a name for each guest.',
} as const;

export const REGISTRANT = { first: 'QA', last: 'MultiLevel6' } as const;
export const GUESTS = [
  { first: 'Michael', last: 'Scott' },
  { first: 'Pam', last: 'Beesly' },
  { first: 'Jim', last: 'Halpert' },
] as const;

export type Person = { first: string; last: string };

export const fullName = (p: Person) => `${p.first} ${p.last}`;

/** Fee descriptions as the site writes them (AC: "Event Fee — Guest: Michael Scott"). */
export function feeDescriptions(p: Person, guest: boolean): { event: string; additional: string } {
  const who = guest ? `Guest: ${fullName(p)}` : fullName(p);
  return { event: `Event Fee — ${who}`, additional: `Additional Event Fee — ${who}` };
}

export const money = (n: number) => `$${n.toFixed(2)}`;

/** Total for a party on the given levels: every attendee pays the level fee plus the additional fee. */
export const partyTotal = (levels: readonly Level[], partySize: number) =>
  levels.reduce((sum, l) => sum + (l.fee + ADDITIONAL_FEE) * partySize, 0);

export function newEmail(): string {
  return `qa.autotest+r6multi.${Date.now()}@example.com`;
}
