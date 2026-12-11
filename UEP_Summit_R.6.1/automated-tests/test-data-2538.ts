/**
 * UEP-2538 — check-in is refused for a registration whose status isn't on the allowed list, and a ticket for another
 * event doesn't pull the person up. AC and Joe's UEPTest setup from Jira, 2026-12-01.
 */

export type RegStatus =
  | 'Registered' | 'Confirmed' | 'Attended' | 'Rescheduled' | 'No-Show'
  | 'Cancelled' | 'Started' | 'In Progress' | 'Invited' | 'Not Planning to Attend';

export const UEP2538 = {
  page: '/apex/SummitEventsCheckInPage',
  kioskPage: '/apex/SummitEventsCheckInPage?kiosk=1',
  /** AC: check-in works for these. */
  allowed: ['Registered', 'Confirmed', 'Attended', 'Rescheduled', 'No-Show'] as const satisfies readonly RegStatus[],
  /** AC: these can't be checked in (event and every session). */
  blocked: ['Cancelled', 'Started', 'In Progress', 'Invited', 'Not Planning to Attend'] as const satisfies readonly RegStatus[],
  tags: { ready: 'Ready to check in', blocked: 'Not available for check-in', done: 'Checked in' },
  /** AC example wording for Cancelled; other statuses only have to say they can't be checked in. */
  cancelledReason: 'This registration was cancelled and can\'t be checked in.',
  blockedReasonPattern: /can.t be checked in/i,
  kioskSeeStaff: 'Please see a staff member.',
  wrongEvent: 'This ticket is for a different event',
  noMatches: 'No matching registrations.',

  /**
   * Joe's free multi-date test event and the date his TEST2538 records are on. Looked up by name in the run's org
   * (CheckIn2538Api.resolveTarget), so no record Id is tied to one org; the suite skips where they don't exist.
   */
  event: { name: 'FY27 | Winter Alumni Receptions | Alumni Relations', shortName: 'Winter Alumni Receptions' },
  instance: { title: 'Networking Evening', when: /Wed, Jan 13\s*·\s*6:00 PM/ },
  /** A different event to scan into (wrong-event check): one of Joe's UEP-2665 external test events. */
  otherEventName: 'FY27 | TEST 2665 | External - standard',

  /** Joe's own records (read only): search TEST2538 on the Winter event. Found by last name, never by Id. */
  joe: {
    search: 'TEST2538',
    ready: ['Nora TEST2538 NoShow', 'Rita TEST2538 Registered'],
    blocked: ['Cara TEST2538 Cancelled', 'Sam TEST2538 Started'],
  },
  sessionTitle: 'QA2538 session',
} as const;
