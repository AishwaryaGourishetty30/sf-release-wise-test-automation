/**
 * Free QA fixture event in UEPTest (R.6.0 fixture freeEventInstanceId), created 2026-11-10 with UEP_Summit_R.6.0/automated-tests/create-free-event.mjs:
 * Active, 18 Dec 2026, free, Guests on, two sessions. The suite only adds registrations and deletes them again.
 */
export const EVENT_ID = process.env.R6_FREE_EVENT_ID ?? 'a3WVZ000001UFFZ2A4';
export const INSTANCE_ID = process.env.R6_FREE_INSTANCE_ID ?? 'a3RVZ000000VtZh2AK';

export const REGISTER_PATH = `events/register?instanceId=${INSTANCE_ID}`;
export const myRegistrationPath = (eventInfo: string) => `events/my-registration?eventInfo=${eventInfo}`;
export const cancelPath = (eventInfo: string) => `events/cancel?eventInfo=${eventInfo}`;

export const SESSIONS = ['Morning Workshop', 'Afternoon Tour'] as const;
export type SessionTitle = (typeof SESSIONS)[number];

export const REGISTRANT = { first: 'QA', last: 'FreeReg6' } as const;
export const GUESTS = [
  { first: 'Michael', last: 'Scott' },
  { first: 'Pam', last: 'Beesly' },
] as const;
export type Person = { first: string; last: string };

export const TEXT = {
  confirmPrompt: 'Are you sure you want to cancel your registration? This cannot be undone.',
  cancelledNotice: 'Your registration has been cancelled.',
  cancelPageDone: 'Registration Cancelled',
  invalidMyRegistration: 'Invalid or expired link.',
  invalidCancel: 'Invalid or expired cancellation link.',
  noEventInfo: 'No registration information provided. Please use the link from your email.',
} as const;

export function newEmail(): string {
  return `qa.autotest+r6free.${Date.now()}@example.com`;
}
