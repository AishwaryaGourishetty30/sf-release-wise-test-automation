/**
 * UEP-1579 — "Event Registration Number: EVR-######" on the registration confirmation page (Joe's decision 2026-10-10,
 * deployed to UEPTest 2026-11-30, PR #403). Fixture: Joe's free multi-level test event in UEPTest.
 */
import type { Level } from '../../tests/uep-1566/multilevel.data';

export const UEP1579 = {
  /** Label text in front of the registration's own record number (Summit_Events_Registration__c.Name). */
  label: 'Event Registration Number:',
  numberPattern: /^EVR-\d{6}$/,
  /**
   * Joe's free multi-level test event (3 dates, up to 2 guests). Looked up by its record Name in the run's org, so no
   * record Id is tied to one org; the multi-level tests skip where it doesn't exist (in UEPTest today).
   */
  multiLevel: {
    recordName: 'FY27 | Winter Alumni Receptions | Alumni Relations',
    eventName: 'Winter Alumni Receptions',
  },
  registrant: { first: 'QA', last: 'AutoTest1579' },
  guests: [
    { first: 'Gina', last: 'Guest1579' },
    { first: 'Gary', last: 'Guest1579' },
  ],
  confirmed: 'Registration Confirmed!',
} as const;

/** The three dates of the Winter event, in date order (only `title` drives the page object; the event is free). */
const level = (title: string): Level => ({
  title, fee: 0, capacity: 50, capacityControl: 'Registrants plus Guests', eventAllocation: '',
});
export const WINTER = {
  opening: level('Opening Night Reception'),
  networking: level('Networking Evening'),
  closing: level('Closing Night Reception'),
} as const;

/** "1/12/2027"-style date shown under each title (US short date). */
export const WINTER_DATES: Record<string, string> = {
  'Opening Night Reception': '1/12/2027',
  'Networking Evening': '1/13/2027',
  'Closing Night Reception': '1/14/2027',
};
