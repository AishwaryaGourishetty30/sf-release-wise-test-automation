/**
 * Story data for the UEP Summit R.6.1 Visibility Control suites (UEP-1236, UEP-2894): AC wording, values and the
 * names of the pages and permission sets the checks look at. Taken from the Jira AC on 2026-11-30.
 *
 * Org profiles and the login (CRM Test Automation, JWT) are common to every release: see common/ at the repo root.
 * Fixture records shared with R.6.0 are in UEP_Summit_R.6.0/automated-tests/test-data.ts.
 */

/** Global value set behind every visibility multi-select. */
export const VALUE_SET = {
  name: 'zBU_Visibility_Groups',
  label: 'Visibility Groups',
  description: 'BU school and program codes used to limit who can see Summit events, dates, sessions and ticket types. '
    + 'Shared by Visibility Integration (written by BUEPx) and Visibility Manual (set by staff) on the Person Account.',
} as const;

export type GroupSource = 'Campus Solutions' | 'Campus Solutions (legacy)' | 'staff only';

/** The 25 Visibility Groups values: API name = school code, label = school name (UEP-1236 AC). */
export const VISIBILITY_GROUPS: readonly { value: string; label: string; source: GroupSource }[] = [
  { value: 'CAS', label: 'College of Arts and Sciences', source: 'Campus Solutions' },
  { value: 'MET', label: 'Metropolitan College', source: 'Campus Solutions' },
  { value: 'QST', label: 'Questrom School of Business', source: 'Campus Solutions' },
  { value: 'BU1', label: 'Boston University', source: 'Campus Solutions' },
  { value: 'ENG', label: 'College of Engineering', source: 'Campus Solutions' },
  { value: 'COM', label: 'College of Communication', source: 'Campus Solutions' },
  { value: 'SAR', label: 'Sargent College of Health & Rehabilitation Sciences', source: 'Campus Solutions' },
  { value: 'GRS', label: 'Graduate School of Arts and Sciences', source: 'Campus Solutions' },
  { value: 'SPH', label: 'School of Public Health', source: 'Campus Solutions' },
  { value: 'MED', label: 'Chobanian & Avedisian School of Medicine', source: 'Campus Solutions' },
  { value: 'CDS', label: 'Faculty of Computing and Data Sciences', source: 'Campus Solutions' },
  { value: 'WED', label: 'Wheelock College of Education & Human Development', source: 'Campus Solutions' },
  { value: 'CFA', label: 'College of Fine Arts', source: 'Campus Solutions' },
  { value: 'SSW', label: 'School of Social Work', source: 'Campus Solutions' },
  { value: 'SDM', label: 'School of Dental Medicine', source: 'Campus Solutions' },
  { value: 'CGS', label: 'College of General Studies', source: 'Campus Solutions' },
  { value: 'STH', label: 'School of Theology', source: 'Campus Solutions' },
  { value: 'SHA', label: 'School of Hospitality Administration', source: 'Campus Solutions' },
  { value: 'LAW', label: 'School of Law', source: 'Campus Solutions' },
  { value: 'GSM', label: 'Graduate School of Management', source: 'Campus Solutions (legacy)' },
  { value: 'SMG', label: 'School of Management', source: 'Campus Solutions (legacy)' },
  { value: 'SON', label: 'School of Nursing', source: 'Campus Solutions (legacy)' },
  { value: 'PIA', label: 'Program in Artisanry', source: 'Campus Solutions (legacy)' },
  { value: 'UNI', label: 'University Professors Program', source: 'Campus Solutions (legacy)' },
  { value: 'ADDL', label: 'Additional Program', source: 'staff only' },
];

/** A multi-select or checkbox from the AC tables. `object` is the API name the field is described on. */
export interface VisibilityField {
  object: string;
  api: string;
  label: string;
  kind: 'multiselect' | 'checkbox';
  help: string;
  description: string;
}

const INTEGRATION_HELP = 'Set by the integration. To give this person a value by hand, use Visibility Manual.';
const INTEGRATION_DESCRIPTION = 'Visibility values written by BUEPx for each source it carries (Campus Solutions today, BBEC later). '
  + 'BUEPx changes only the values that belong to the feed it is running. Read by the Summit visibility check together '
  + 'with Visibility Manual. Do not edit by hand.';
const MANUAL_HELP = 'Add a value here to let this person see events, sessions and tickets limited to that group.';
const MANUAL_DESCRIPTION = 'Visibility values added by staff. Integrations never write this field. Read by the Summit '
  + 'visibility check together with Visibility Integration.';

/** UEP-1236: the two Person Account fields, on Contact (__c, where the metadata lives) and Person Account (__pc). */
export const UEP1236 = {
  integration: { object: 'Contact', api: 'zBU_Visibility_Integration__c', label: 'Visibility Integration', kind: 'multiselect', help: INTEGRATION_HELP, description: INTEGRATION_DESCRIPTION },
  manual: { object: 'Contact', api: 'zBU_Visibility_Manual__c', label: 'Visibility Manual', kind: 'multiselect', help: MANUAL_HELP, description: MANUAL_DESCRIPTION },
  personAccountFields: ['zBU_Visibility_Integration__pc', 'zBU_Visibility_Manual__pc'],
  /** Lightning record page for Person Accounts (Dynamic Forms) and the section the AC names. */
  recordPage: 'Account_Record_Page1',
  section: 'Event Visibility',
  /** Only BUEPx writes Visibility Integration. */
  integrationWriterPermissionSet: 'BUEPX_Integration',
  /** Staff with admin field access. */
  adminPermissionSet: 'Summit_Events_Admin',
  /** A person carrying values across both fields (TC-009). */
  sample: { integration: ['CAS', 'ENG'], manual: ['ADDL', 'LAW'] },
  person: { first: 'QA', last: 'AutoTest R61 Visibility' },
} as const;

/** UEP-2894: the five event-side fields. */
export const UEP2894 = {
  fields: [
    {
      object: 'Summit_Events__c', api: 'Visibility_Control__c', label: 'Visibility Control', kind: 'multiselect',
      help: 'Groups this event is meant for. Blank means everyone. Only limits who can see it when Enforce Visibility is checked. '
        + 'Listing pages can also use these values to decide where the event appears.',
      description: 'Visibility groups for this event. When Enforce_Visibility__c is true, only people whose zBU_Visibility_Integration__c '
        + 'or zBU_Visibility_Manual__c shares at least one value can see and register; blank means open to all. An instance can '
        + 'replace these values with Visibility_Control_Override__c. Listing page scopes can also filter on this field to route '
        + 'events to pages (UEP-1878). Read by the Summit visibility check.',
    },
    {
      object: 'Summit_Events__c', api: 'Enforce_Visibility__c', label: 'Enforce Visibility', kind: 'checkbox',
      help: "Check to hide this event's dates, sessions and ticket types from anyone whose visibility groups don't match. "
        + 'Leave unchecked and the event works as it does today.',
      description: 'Turns on the Summit visibility check for this event, its instances, session types and ticket types. When false, '
        + 'Visibility Control values only route the event to listing pages and never limit who can see or register. Defaults to '
        + "false so existing events keep today's behaviour.",
    },
    {
      object: 'Summit_Events_Instance__c', api: 'Visibility_Control_Override__c', label: 'Visibility Control Override', kind: 'multiselect',
      help: "Groups for this date only. Replaces the event's Visibility Control. Leave blank to use the event's.",
      description: "Instance-level visibility groups. When set, they replace the event's Visibility_Control__c for this instance; when "
        + "blank, the event's values apply. Named <event field>_Override__c so Summit listing filters use it automatically "
        + '(SummitEventsController.instanceOverrideFor, UEP-2475).',
    },
    {
      object: 'Summit_Events_Appointment_Type__c', api: 'Visibility_Control__c', label: 'Visibility Control', kind: 'multiselect',
      help: 'Groups this session is meant for. Blank means everyone. Only enforced when the event has Enforce Visibility checked.',
      description: "Visibility groups for this session type. When the parent event's Enforce_Visibility__c is true, the session shows "
        + 'in the picker and can be saved only by people who share at least one value; blank means open to all. Read by the '
        + 'Summit visibility check.',
    },
    {
      object: 'Summit_Events_Ticket_Type__c', api: 'Visibility_Control__c', label: 'Visibility Control', kind: 'multiselect',
      help: 'Groups this ticket type is meant for. Blank means everyone. Only enforced when the event has Enforce Visibility checked.',
      description: "Visibility groups for this ticket type. When the parent event's Enforce_Visibility__c is true, the ticket type "
        + 'shows and can be selected only by people who share at least one value; blank means open to all. Read by the Summit '
        + 'visibility check.',
    },
  ] satisfies readonly VisibilityField[],
  /** Where event managers see each field: a Lightning record page (Dynamic Forms) or a classic page layout. */
  placement: [
    { object: 'Summit_Events__c', fields: ['Visibility_Control__c', 'Enforce_Visibility__c'], recordPage: 'Summit_Events_Record_Page' },
    { object: 'Summit_Events_Instance__c', fields: ['Visibility_Control_Override__c'], layout: 'Summit Events Instance Default Layout' },
    { object: 'Summit_Events_Appointment_Type__c', fields: ['Visibility_Control__c'], layout: 'Summit Events Appointment Default Layout' },
    { object: 'Summit_Events_Ticket_Type__c', fields: ['Visibility_Control__c'], layout: 'Summit Events Ticket Type Layout' },
  ],
  /** Event managers (Summit Events Admin access) see and edit all five fields. */
  adminPermissionSet: 'Summit_Events_Admin',
  /** Values saved on the throwaway records (TC-010) and the switch-off guest check (TC-011). */
  sample: ['CAS', 'ENG'],
  instanceOverride: ['LAW'],
  sessionTitle: 'QAR6A visibility session',
  ticket: { name: 'QAR6A visibility ticket', price: 0 },
  /** Guest who registers on the switch-off event (TC-014). */
  registrant: { first: 'QA', last: 'AutoTest R61 Guest' },
} as const;

/** A value that is not on the Visibility Groups list, refused by the restricted multi-selects. */
export const NOT_A_GROUP = 'ZZZ';

// -------------------------------------------------------------------------------------------------
// UEP-2115 — donation lines show their event; BBEC Export 4 carries paid gifts only (AC from Jira, 2026-12-01)
// -------------------------------------------------------------------------------------------------

export const UEP2115 = {
  donationFeeType: 'Optional Donation',
  /** Fee → Event lookup the story fills (SummitEventsRegistrationService.saveDonation + one-time back-fill). */
  eventField: 'Summit_Events__c',
  startedStatus: 'Started',
  /** Reports in the Advancement Events folder, found by developer name so the suite works in every org. */
  export4: {
    developerName: 'BBEC_Export_4_Event_Donations',
    label: 'BBEC Export 4 - Event Donations',
    /** Filter 5 (AC 5): registration status is not Started. */
    statusFilter: { column: 'Summit_Events_Fee__c.Event_Registration__c.Status__c', operator: 'notEqual', value: 'Started' },
    /** Filter 1: Optional Donation lines only. */
    typeFilter: { column: 'Summit_Events_Fee__c.Event_Fee_Type__c', operator: 'equals', value: 'Optional Donation' },
    /** Technical Approach: "1 AND 5 AND (2 OR 3 OR 4)"; the org has the equivalent "1 AND (2 OR 3 OR 4) AND 5". */
    booleanFilters: ['1 AND 5 AND (2 OR 3 OR 4)', '1 AND (2 OR 3 OR 4) AND 5'],
    /** The three "modified YESTERDAY" filters (2, 3, 4). Widened at run time so a gift made today shows. */
    dateFilterIndexes: [1, 2, 3],
    registrationIdColumn: 'Summit_Events_Fee__c.Event_Registration__c.Id',
    /** AC 6: what a paid gift shows on Export 4 (amount, fund, payment details, registrant, event). */
    columns: {
      amount: 'Summit_Events_Fee__c.Event_Fee__c',
      fund: 'Summit_Events_Fee__c.Event_Fee_Allocation__c.Name__lookup',
      fundNumber: 'Summit_Events_Fee__c.Event_Fee_Allocation__c.zBU_Fund_Number__c',
      payment: 'Summit_Events_Fee__c.Event_Registration__c.zBU_Summit_Events_Payment__c.Name__lookup',
      paymentStatus: 'Summit_Events_Fee__c.Event_Registration__c.zBU_Summit_Events_Payment__c.Payment_Status__c',
      paymentAmount: 'Summit_Events_Fee__c.Event_Registration__c.zBU_Summit_Events_Payment__c.Payment_Amount__c',
      donationAmount: 'Summit_Events_Fee__c.Event_Registration__c.zBU_Summit_Events_Payment__c.zBU_Donation_Amount__c',
      transactionId: 'Summit_Events_Fee__c.Event_Registration__c.zBU_Summit_Events_Payment__c.Transaction_ID__c',
      registration: 'Summit_Events_Fee__c.Event_Registration__c.Name__lookup',
      status: 'Summit_Events_Fee__c.Event_Registration__c.Status__c',
      firstName: 'Summit_Events_Fee__c.Event_Registration__c.Registrant_First_Name__c',
      lastName: 'Summit_Events_Fee__c.Event_Registration__c.Registrant_Last_Name__c',
      buid: 'Summit_Events_Fee__c.Event_Registration__c.Contact__c.zBU_BUID__c',
      eventId: 'Summit_Events_Fee__c.Event_Registration__c.Event__c.Id',
      eventName: 'Summit_Events_Fee__c.Event_Registration__c.Event_Name__c',
    },
  },
  missingEventReport: {
    developerName: 'Donation_Missing_Event_Name_7zb',
    label: 'Donation Missing Event Name',
    eventNameColumn: 'Summit_Events_Fee__c.Summit_Events__c.Event_Name__c',
    eventColumn: 'Summit_Events_Fee__c.Summit_Events__c.Name',
  },
  folder: 'Advancement Events',
  /** Gifts on the DTS fixture event ($5 / $10 / $15 / $20 buttons, one fund: Donation Allocation1 in UEPTest). */
  abandonedGift: '$10',
  changedGift: '$15',
  paidGift: '$5',
} as const;
