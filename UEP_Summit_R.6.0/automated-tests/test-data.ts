/**
 * UEP Summit R.6.0 — ALL test data for the R.6.0 suites, in one file.
 *
 *   Part 1  Org profiles: which org to run in, and the event records (fixtures) each suite uses there.
 *   Part 2  Story data: inputs and expected results (AC wording, messages, picklist values) for every spec.
 *
 * Choosing the org
 *   TEST_ENV=ueptest (default) or TEST_ENV=sptest, usually set in .env. The easy way:
 *     npm run test:r6                    (the org in TEST_ENV)
 *     npm run test:r6:ueptest            npm run test:r6:sptest
 *     npm run test:r6:sptest -- --project=r6-advancement
 *   TEST_ORG (set by the runner) wins over TEST_ENV. Any other value stops the run before a test starts.
 *
 * Login (common/ folder at the repo root: orgs.ts, sf-auth.ts, org-session.ts)
 *   Every suite logs in as the org's CRM Test Automation user with the OAuth JWT bearer flow, from .env: the
 *   profile's usernameEnv / clientIdEnv, plus the private key in SF_JWT_KEY (PEM text) or SF_JWT_KEY_FILE (path).
 *   No Salesforce CLI login is needed. The run refuses to start when the login lands in another org than the
 *   profile's, or is not the automation user. The .env SF_ORG_ALIAS / BASE_URL of the older suites are ignored here.
 *
 * Fixtures
 *   A fixture left blank for an org makes the tests that need it SKIP with a message naming the setting, instead of
 *   failing or touching the wrong data. Create a missing one with `npm run r6:fixtures -- <org> <questions|multilevel|free>`
 *   (it checks the alias points at that org before writing), then paste its Id here. Never run the underlying
 *   create-*.mjs scripts directly for another org: they default to UEPTest.
 *
 * Its only import is common/orgs.ts (no imports of its own), so the fixture scripts (.mjs) can still load this file
 * through Node's type stripping.
 */

// =================================================================================================
// Part 1 — Org profiles
// =================================================================================================

import { ORG_CONNECTIONS, lightningHost, resolveOrgKey, type OrgConnection, type OrgKey } from '../../common/orgs.ts';

export type { OrgKey } from '../../common/orgs.ts';
export { lightningHost };

export interface Ticket {
  name: string;
  price: number;
}

export interface Fixtures {
  /**
   * A working public Engage event, cloned (its site settings) for every throwaway QAR6A event. It may be multi-level:
   * the clone is made single-level.
   */
  basicTemplateEventId?: string;
  /** A ticketed event with the Stripe gateway; cloned for the UEP-2820 ticketed events. */
  ticketedTemplateEventId?: string;
  /** R.6.0 custom-questions QA event + its instance (create-questions-event.mjs). Used by r6-questions. */
  questionsEventId?: string;
  questionsInstanceId?: string;
  /**
   * Ticketed instance with guests, sessions, two ticket types and the donation step, Stripe test mode
   * (Digital Transformation Summit in UEPTest). Used by uep-2807 / uep-2808. The two tickets must be offered on it.
   */
  dtsInstanceId?: string;
  dtsTickets?: { t2: Ticket; t3: Ticket };
  /** UEP-1566 QA multi-level event (tests/uep-1566/create-qa-event.mjs). Used by uep-2807 TC-006/007. */
  multiLevelEventId?: string;
  /** UEP-210 QA free event instance (tests/uep-210/create-qa-event.mjs). Used by uep-2807 TC-005. */
  freeEventInstanceId?: string;
  /** When UEP-2396 (fee → payment link) was deployed to the org, UTC. Used by uep-2807 TC-011 / TC-012. */
  uep2396DeployedAt?: string;
}

/** Connection details (common/orgs.ts) plus this release's fixtures and the CLI alias the fixture scripts use. */
export interface OrgProfile extends OrgConnection {
  /**
   * Salesforce CLI alias, used only by the one-time fixture create scripts (create-fixtures.mjs), never by test runs
   * (sf org login web --alias <alias> --instance-url https://test.salesforce.com).
   */
  sfOrgAlias: string;
  fixtures: Fixtures;
}

export const ORGS: Record<OrgKey, OrgProfile> = {
  ueptest: {
    ...ORG_CONNECTIONS.ueptest,
    sfOrgAlias: 'Ueptest',
    fixtures: {
      basicTemplateEventId: 'a3WVZ000001R1Yv2AK', // FY27 | Multi level All Event | BUTI
      ticketedTemplateEventId: 'a3WVZ000001QdYD2A0', // FY27 | Digital Transformation Summit | BUTI
      questionsEventId: 'a3WVZ000001UUw92AG', // FY27 | QA R6.0 Custom Questions (created 2026-11-16)
      questionsInstanceId: 'a3RVZ000000WGKz2AO', // S-000372 Custom Questions QA Day
      // r6:fixtures ueptest checkout 2027-06-30 (created 2026-12-01; event a3WVZ000001VI1h2AG, cloned from DTS). The
      // earlier DTS instance S-000054 (a3RVZ000000ROCj2AO) closed on 30 Nov 2026.
      dtsInstanceId: 'a3RVZ000000XRpR2AW',
      dtsTickets: {
        t2: { name: 'QA R6 Checkout Ticket 2', price: 22 },
        t3: { name: 'QA R6 Checkout Ticket 3', price: 13 },
      },
      multiLevelEventId: 'a3WVZ000001UF972AG', // FY27 | QA UEP-1566 Multi-Level Guest Fees
      freeEventInstanceId: 'a3RVZ000000VtZh2AK', // S-000340 Cancellation QA Day (QA UEP-210 event)
      uep2396DeployedAt: '2026-11-06T11:00:00Z', // first linked payment EvtPay-0485 at 11:31 UTC
    },
  },
  sptest: {
    ...ORG_CONNECTIONS.sptest,
    sfOrgAlias: 'Sptest',
    fixtures: {
      // FY27 | All Summit Event | BUTI: Active, ticketed, Stripe — same shape as the UEPTest templates (checked 2026-11-18).
      basicTemplateEventId: 'a3WVZ000001R6gf2AC',
      ticketedTemplateEventId: 'a3WVZ000001R6gf2AC',
      questionsEventId: 'a3WVZ000001UsQb2AK', // r6:fixtures sptest questions (created 2026-11-19)
      questionsInstanceId: 'a3RVZ000000Wc6z2AC',
      // SPTest has no Digital Transformation Summit: r6:fixtures sptest checkout 2027-01-20 (created 2026-11-19),
      // event a3WVZ000001Usws2AC "FY27 | QA R6 Ticketed Checkout | BUTI".
      dtsInstanceId: 'a3RVZ000000WdFx2AK',
      dtsTickets: {
        t2: { name: 'QA R6 Checkout Ticket 2', price: 22 },
        t3: { name: 'QA R6 Checkout Ticket 3', price: 13 },
      },
      multiLevelEventId: 'a3WVZ000001UsSD2A0', // r6:fixtures sptest multilevel (created 2026-11-19)
      freeEventInstanceId: 'a3RVZ000000WcDR2A0', // r6:fixtures sptest free 2027-01-15 (created 2026-11-19)
      uep2396DeployedAt: '2026-11-12T17:16:44Z', // deploy 0AfVZ00000GRjxV (SummitEventsPaymentService); first linked payment EvtPay-0044 17:28 UTC
    },
  },
};

/** The org profile for TEST_ORG, else TEST_ENV (default ueptest). Throws on an unknown org (common/orgs.ts). */
export function resolveOrg(value?: string): OrgProfile {
  const profile = ORGS[value === undefined ? resolveOrgKey() : resolveOrgKey(value)];
  // Fixture scripts only: R6_SF_ORG_ALIAS points them at another CLI alias. Test runs never use a CLI alias.
  const alias = process.env.R6_SF_ORG_ALIAS?.trim();
  return alias ? { ...profile, sfOrgAlias: alias } : profile;
}

/** The org this run uses. */
export const ORG: OrgProfile = resolveOrg();

// =================================================================================================
// Part 2 — Story data
// =================================================================================================

/** Registrant phone used on every Engage form. */
export const PHONE = '6175550100';

/** Stripe test card (test mode only). */
export const STRIPE_TEST_CARD = { number: '4242424242424242', expiry: '1234', cvc: '123', country: 'US', postalCode: '02215' } as const;

// -------------------------------------------------------------------------------------------------
// Throwaway QAR6A events (Advancement stories UEP-2853 / 218 / 2820 / 2821 / 2840 / 2869)
// -------------------------------------------------------------------------------------------------

/** Every event the Advancement helper creates is named "QAR6A …" and deleted after the run. */
export const PREFIX = 'QAR6A';

export const THROWAWAY_EVENT = {
  /** Days from today for the throwaway events (R6A_EVENT_DAYS_AHEAD overrides). */
  daysAhead: Number(process.env.R6A_EVENT_DAYS_AHEAD ?? 21),
  responsibleDepartment: 'Alumni Relations',
  filterCategory: 'Social',
  emailRestriction: 'No limit',
  /** Instance times are written with a Z suffix: the site shows the stored time as-is (6:00 PM – 8:00 PM). */
  instanceStartTime: '18:00:00.000Z',
  instanceEndTime: '20:00:00.000Z',
  /** How the site shows instanceStartTime. */
  startTimeShown: /6:00\s?PM/,
  capacity: 50,
  location: `${PREFIX} Hall`,
} as const;

// -------------------------------------------------------------------------------------------------
// UEP-2807 / UEP-2808 (UEP-2396) — fee ↔ payment link, paid-fee lock
// -------------------------------------------------------------------------------------------------

export type DonationAmount = '$5' | '$10' | '$15' | '$20';

export const UEP2396 = {
  registrant: { first: 'QA', last: 'AutoTest2396' },
  /** Text answer for the optional "expectations" question on the DTS event. */
  expectationsAnswer: 'QA automated test registration',
  donation: '$5' as DonationAmount,
  changedDonation: '$20' as DonationAmount,
  unpaidDonation: '$10' as DonationAmount,
  donationFeeType: 'Optional Donation',
  eventFeeType: 'Event',
  editedFirstName: 'QAedited',
  cartGuest: { first: 'Guest', last: 'Link2396' },
  /** SummitEventsRegistrationService.PAID_FEES_LOCKED_MESSAGE (UEP-2808). */
  paidFeesLockedMessage: 'This registration has already been paid, so its fees can\'t be changed. '
    + 'Please contact the event organizer if you need to make a change.',
  relatedList: { label: 'Summit Events Fees', columns: ['Event_Fee_Type__c', 'Description__c', 'Event_Fee__c', 'Event_Fee_Allocation__r.Name'] },
  relatedListHeaders: ['Event Fee Type', 'Description', 'Event Fee', 'Event Fee Allocation'],
} as const;

export const amountOf = (d: DonationAmount): number => Number(d.slice(1));

// -------------------------------------------------------------------------------------------------
// UEP-1305 / UEP-1308 / UEP-1309 / UEP-2705 — custom questions (on the questions fixture event)
// -------------------------------------------------------------------------------------------------

/** Question labels on the questions fixture event, with the registration field each saves to. */
export const Q = {
  dining: { label: 'Will you be joining us for dinner?', field: 'zBU_Dining_Needs__c' }, // Picklist Yes/No, both, required, half width, help + instructions
  nut: { label: 'Do you have a food allergy?', field: 'zBU_Nut_Allergy__c' }, // Checkbox, both, shows when Dining Needs = "yes"
  nutDetails: { label: 'Please describe your food allergy', field: 'zBU_Nut_Allergy_Details__c' }, // Text Area, both, required, shows when Nut Allergy Checked
  emergencyName: { label: 'Emergency Contact Name', field: 'zBU_Emergency_Contact_Name__c' }, // Textbox, both, required
  accommodation: { label: 'Accessibility needs for the tour', field: 'zBU_Accommodation_Details__c' }, // Text Area, both, required when Campus Tour Checked (order 65, after the tour question at 55; set 2026-11-18)
  emergencyPhone: { label: 'Emergency Contact Phone', field: 'zBU_Emergency_Contact_Phone__c' }, // Phone, both, third width
  tour: { label: 'I\'d like to join the campus tour', field: 'zBU_Interested_In_Campus_Tour__c' }, // Checkbox, both
  dob: { label: 'Date of Birth', field: 'Registrant_Date_of_Birth__c' }, // Date, registrant only
  otherEmail: { label: 'Alternate Email Address', field: 'Registrant_Other_Email__c' }, // Email, registrant only
  shirt: { label: 'T-Shirt Size', field: 'Registrant_Name_Tag__c' }, // Picklist S/M/L/XL into a text field, registrant only
  gender: { label: 'Gender', field: 'Registrant_Gender__c' }, // Picklist from an existing field, registrant only
  years: { label: 'Graduation Year', field: 'Group_Number__c' }, // Textbox into a number field, registrant only
  hiddenDefault: { label: 'Registration Source (hidden)', field: 'Registrant_Company_Organization__c', defaultValue: 'QA hidden default' },
  hiddenNoDefault: { label: 'Internal Notes (hidden)', field: 'Registrant_Title__c' },
  guestNotes: { label: 'Guest\'s relationship to you', field: 'Dietary_Ristrictions__c' }, // Text Area, guests only, required
} as const;

/** Labels in the order the registration step shows them (Display Order). */
export const REGISTRANT_STEP_ORDER = [
  Q.dining.label, Q.emergencyName.label, Q.emergencyPhone.label, Q.tour.label, Q.dob.label,
  Q.accommodation.label, Q.otherEmail.label, Q.shirt.label, Q.gender.label, Q.years.label,
];

/**
 * Standard (non-custom-question) fields the questions fixture event may also ask. Since 2026-11-18 the UEPTest event
 * asks the standard Ask_* fields (Date of Birth, Gender, Title, Company …) and Additional Info questions, one of them
 * required. The custom-question checks are scoped to the question form, so these never get mixed up with the custom
 * questions of the same name. A required one is answered when the event shows it, and skipped when it does not.
 */
export const QUESTIONS_EVENT_STANDARD = {
  requiredText: [
    {
      label: 'Do you have any specific questions or expectations for the event that you would like us to address?',
      answer: 'QA automated test registration',
    },
  ],
} as const;
export const GUEST_STEP_LABELS = [
  Q.dining.label, Q.emergencyName.label, Q.accommodation.label, Q.emergencyPhone.label, Q.tour.label, Q.guestNotes.label,
];

export const QUESTIONS_TEXT = {
  instructions: 'QA instructions: dining questions follow.',
  helpText: 'Tell us if you have any dining needs.',
  pleaseAnswer: 'Please answer this question.',
  invalidEmail: 'Enter a valid email address, such as name@email.com.',
  noCharge: 'There is no charge to register for this event.',
  /** Shown by the page on text questions with no Text Limit (defect, see UEP-1305/2705 sheet). */
  bogusLimit: 'Limit reached. You can only use null characters in this field.',
};

/** Answers the registration journey types in, and what each saves as. */
export const QUESTIONS_ANSWERS = {
  emergencyName: 'Jane Doe',
  accommodation: 'Wheelchair access',
  nutDetailsTemporary: 'Temporary answer',
  emergencyPhone: '6175550111',
  dobTyped: 'Jan 15, 1990',
  dobSaved: '1990-01-15',
  otherEmail: 'other.qa@example.com',
  shirt: 'M',
  gender: 'Female',
  yearsTyped: '7',
  yearsSaved: 7,
  guestEmergencyNames: ['EC One', 'EC Two'],
  guestNutDetails: 'Almonds',
  guestNotes: (first: string) => `Notes for ${first}`,
  options: { dining: ['Yes', 'No'], shirt: ['S', 'M', 'L', 'XL'], gender: ['Female', 'Male'] },
} as const;

/** Setup errors, word for word (UEP-1305 rules in SummitEventsQuestionService; UEP-1308 validation rules). */
export const SETUP = {
  noMapToField: 'Choose a Map to Field. Without one, the answer isn\'t saved anywhere.',
  notAField: (f: string) => `"${f}" isn't a field on Summit Events Registration. Check the Map to Field spelling.`,
  calculated: (f: string) => `"${f}" is calculated by Salesforce and can't hold an answer. Pick another field.`,
  wrongType: (type: string, f: string, fieldType: string) =>
    `A ${type} question can't save into "${f}", which is a ${fieldType} field. Pick a matching field or change the question type.`,
  badChoice: (f: string, choice: string) =>
    `"${f}" only accepts its own choices, and "${choice}" isn't one of them. Match its choices exactly or pick a text field.`,
  controllerSameEventEarlier: 'The controlling question must be on the same event and come earlier in the form. '
    + 'Pick a question from this event with a lower Display Order, or raise this question\'s Display Order.',
  requiredOrRequiredWhen: 'Choose one: tick Required to make this question always required, or set Required When Question '
    + 'to make it required only for some answers. Not both.',
  answerNeedsQuestion: 'Pick the question whose answer makes this one required, or clear Required When Answer.',
  requiredWhenSameEvent: 'The question that makes this one required must be a different question on the same event.',
};

/** UEP-1308 field help text and descriptions, word for word from the story. */
export const FIELD_TEXT = {
  zBU_Required_When_Question: {
    help: 'Make this question required only when this question gets the answer in Required When Answer. Leave Required unticked when you use this.',
    description: 'UEP-1308. The question on the same event whose answer makes this question required. Use instead of Required '
      + '(not both: zBU_Required_Or_Required_When). The question is required while it shows and this question\'s answer matches '
      + 'Required When Answer. It must be another question on the same event (zBU_Required_When_Same_Event); Display Order does '
      + 'not matter. Read by SummitEventsQuestionService (enforced on save) and summitEventsQuestionForm (marked required as the '
      + 'registrant answers). Registration and Guests steps.',
  },
  zBU_Required_When_Answer: {
    help: 'The answer that makes this question required, ie- Yes, or Checked. Separate several with semicolons. Blank means any answer.',
    description: 'UEP-1308. The answer to Required When Question that makes this question required. Same rule as Controlling Logic: '
      + 'several answers separated by semicolons, any one counts, not case-sensitive; for a checkbox use Checked or Unchecked; '
      + 'blank means any answer (a checkbox must be checked). Needs Required When Question (zBU_Required_When_Answer_Needs_Question). '
      + 'Read by SummitEventsQuestionService and summitEventsQuestionForm.',
  },
};

/** UEP-1309 Registrant Type labels (value → label). */
export const REGISTRANT_TYPE_LABELS = {
  Registrant: 'Registrant only', Guest: 'Guests only', 'Registrant and Guest': 'Registrant and guests',
};

/** Fields in the Show and Require Rules section of the Summit Events Question page (UEP-1308). */
export const SHOW_AND_REQUIRE_SECTION = {
  heading: 'Show and Require Rules',
  fields: ['Controlling_Logic__c', 'Controlling_Question__c', 'zBU_Required_When_Answer__c', 'zBU_Required_When_Question__c'],
};

export const QUESTIONS_REGISTRANT = { first: 'QA', last: 'Questions6' } as const;
export const QUESTIONS_GUESTS = [{ first: 'Michael', last: 'Scott' }, { first: 'Pam', last: 'Beesly' }] as const;

// -------------------------------------------------------------------------------------------------
// UEP-2853 — Orientation answer fields on Summit Events Registration
// -------------------------------------------------------------------------------------------------

export type Uep2853Kind = 'picklist' | 'checkbox' | 'text255' | 'longtext' | 'phone';
export interface Uep2853Field {
  api: string;
  label: string;
  kind: Uep2853Kind;
  restricted?: 'health' | 'contact';
  help: string;
  description: string;
}

export const UEP2853 = {
  layout: 'Summit Events Registration Default Layout',
  section: 'Orientation Information',
  firstRow: ['Group_Number__c', 'Group_Text__c'],
  /** Every description ends with this sentence. */
  ending: 'Filled from a Summit Events Question whose Map to Field names this field, when the registrant answers it on the '
    + 'registration form. Staff can also edit it.',
  health: 'Restricted: health information.',
  contact: 'Restricted: personal contact details.',
  adminOnly: 'Field access only through Summit_Events_Admin.',
  diningValueSet: 'zBU_Yes_No',
  /** Values saved by TC-008. */
  longText: 'Severe tree nut allergy; carries an EpiPen. '.repeat(30).trimEnd(), // ~1,300 characters
  phone: '617.555.0100 ext 12',
  /** The AC table, word for word. */
  fields: [
    { api: 'zBU_Dining_Needs__c', label: 'Dining Needs', kind: 'picklist',
      help: 'Yes if the registrant has dining preferences or food allergies.',
      description: 'Whether the registrant has dining preferences or food allergies. Opens the meal and allergy questions when Yes. Reports use it to count registrants with no dining needs.' },
    { api: 'zBU_Vegetarian_Meals__c', label: 'Vegetarian Meals', kind: 'checkbox',
      help: 'Checked if the registrant requires vegetarian meals.',
      description: 'The registrant requires vegetarian meals. Read by catering reports.' },
    { api: 'zBU_Vegan_Meals__c', label: 'Vegan Meals', kind: 'checkbox',
      help: 'Checked if the registrant requires vegan meals.',
      description: 'The registrant requires vegan meals. Read by catering reports.' },
    { api: 'zBU_Kosher_Meals__c', label: 'Kosher Meals', kind: 'checkbox',
      help: 'Checked if the registrant requires kosher meals.',
      description: 'The registrant requires kosher meals. Read by catering reports.' },
    { api: 'zBU_Halal_Meals__c', label: 'Halal Meals', kind: 'checkbox',
      help: 'Checked if the registrant requires halal meals.',
      description: 'The registrant requires halal meals. Read by catering reports.' },
    { api: 'zBU_Dairy_Free_Meals__c', label: 'Dairy Free Meals', kind: 'checkbox', restricted: 'health',
      help: 'Checked if the registrant requires dairy-free meals.',
      description: 'The registrant requires dairy-free meals. Read by catering reports.' },
    { api: 'zBU_Dairy_Allergy_Details__c', label: 'Dairy Allergy Details', kind: 'text255', restricted: 'health',
      help: 'What the registrant told us about their dairy allergy.',
      description: 'Details of the registrant\'s dairy allergy. Asked when Dairy Free Meals is checked.' },
    { api: 'zBU_Gluten_Free__c', label: 'Gluten Free', kind: 'checkbox', restricted: 'health',
      help: 'Checked if the registrant requires gluten-free meals.',
      description: 'The registrant requires gluten-free meals. Read by catering reports.' },
    { api: 'zBU_Gluten_Free_Details__c', label: 'Gluten Free Details', kind: 'longtext', restricted: 'health',
      help: 'What the registrant told us about their gluten-free request.',
      description: 'Details of the registrant\'s gluten-free request, ie- a medical need such as celiac disease. Asked when Gluten Free is checked.' },
    { api: 'zBU_Nut_Allergy__c', label: 'Nut Allergy', kind: 'checkbox', restricted: 'health',
      help: 'Checked if the registrant has a nut or peanut allergy.',
      description: 'The registrant has a nut or peanut allergy. Read by catering reports.' },
    { api: 'zBU_Nut_Allergy_Details__c', label: 'Nut Allergy Details', kind: 'longtext', restricted: 'health',
      help: 'What the registrant told us about their nut allergy.',
      description: 'Details of the registrant\'s nut allergy: which nuts, severity, EpiPen, cross-contact tolerance. Asked when Nut Allergy is checked.' },
    { api: 'zBU_Additional_Allergy__c', label: 'Additional Allergy', kind: 'checkbox', restricted: 'health',
      help: 'Checked if the registrant has another allergy.',
      description: 'The registrant has an allergy not listed in the other meal and allergy fields.' },
    { api: 'zBU_Additional_Allergy_Details__c', label: 'Additional Allergy Details', kind: 'longtext', restricted: 'health',
      help: 'What the registrant told us about their other allergies.',
      description: 'Details of any other allergy, food or otherwise, including severity. Asked when Additional Allergy is checked.' },
    { api: 'zBU_Accommodation_Details__c', label: 'Accommodation Details', kind: 'longtext', restricted: 'health',
      help: 'What the registrant told us about their accommodation needs.',
      description: 'Disability or accommodation needs for the event (housing, dining, communication, architectural access). Can trigger a staff accommodations alert.' },
    { api: 'zBU_Additional_Accommodations__c', label: 'Additional Accommodations', kind: 'longtext', restricted: 'health',
      help: 'Any other accommodation the registrant asked for.',
      description: 'Accommodation needs that do not fall under Accommodation Details. Can trigger a staff accommodations alert.' },
    { api: 'zBU_Emergency_Contact_Name__c', label: 'Emergency Contact Name', kind: 'text255', restricted: 'contact',
      help: 'Who to contact in an emergency during the event.',
      description: 'Name of the person to contact in an emergency during the event.' },
    { api: 'zBU_Emergency_Contact_Phone__c', label: 'Emergency Contact Phone', kind: 'phone', restricted: 'contact',
      help: 'The emergency contact\'s phone number.',
      description: 'Phone number of the emergency contact during the event.' },
    { api: 'zBU_Participant_Sign_Off__c', label: 'Participant Sign Off', kind: 'text255',
      help: 'The name the registrant typed to accept the participation responsibilities.',
      description: 'The name the registrant typed to confirm they read and understand the event\'s participation responsibilities.' },
    { api: 'zBU_Visited_Campus__c', label: 'Visited Campus', kind: 'checkbox',
      help: 'Checked if the registrant has visited campus before.',
      description: 'The registrant has visited the Boston University campus before. Read by reports.' },
    { api: 'zBU_Interested_In_Campus_Tour__c', label: 'Interested In Campus Tour', kind: 'checkbox',
      help: 'Checked if the registrant wants the optional campus tour.',
      description: 'The registrant is interested in an optional campus tour during the event. Read by tour planning reports.' },
  ] as Uep2853Field[],
};

// -------------------------------------------------------------------------------------------------
// UEP-218 — Instance Details Page Link
// -------------------------------------------------------------------------------------------------

export const UEP218 = {
  label: 'Instance Details Page Link',
  help: 'Web address of this date\'s public details page, the same page people reach from More Info on the Events home page. '
    + 'Copy it to share or use in emails. Blank for multi-level events and events that use an alternate registration page.',
  description: 'Formula. Full web address of the public details page for this instance on the Experience Cloud site, built as '
    + 'Experience Site Base URL / Experience Events Path / detail?instanceId= plus the instance Id. Uses Summit Events Settings, so it '
    + 'follows the site in each org. Plain text with no link markup, so it can be synced to Marketing Cloud and used in emails. Blank '
    + 'for multi-level events and when the event or instance has an Alternate Registration URL, because those don\'t use a details '
    + 'page. Matches the More Info link on the Events home page.',
  layout: 'Summit Events Instance Default Layout',
  section: 'Information',
  previousField: 'Registration_Link__c',
  /** Default Experience Events Path when Summit Events Settings leaves it blank. */
  defaultEventsPath: 'events',
  alternateUrl: 'https://www.bu.edu/alumni/',
  multiLevelRegistrationPath: 'events/multi-level-event-registration',
} as const;

// -------------------------------------------------------------------------------------------------
// UEP-2820 — Ticket price editable after save
// -------------------------------------------------------------------------------------------------

export const UEP2820 = {
  costCenterCode: '1234567890',
  costCenterMessage: 'This ticket has a price, so a cost center code is required. Set the Cost Center Code on the related event, '
    + 'or a Cost Center Code Override on the related instance or session, before saving the ticket.',
  removedRule: 'Price_Not_Editable_After_Create',
  costCenterRule: 'zBU_Cost_Center_Required_When_Priced',
  reports: ['Registrations_with_Tickets_and_Payments', 'BBEC_Export_2_Event_Registrations'],
  ticketName: `${PREFIX} General Admission`,
  registrant: { first: 'QA', last: 'AutoTest2820' },
  firstPrice: 10,
  changedPrice: 15,
} as const;

// -------------------------------------------------------------------------------------------------
// UEP-2821 — Move an Event Instance to another Event
// -------------------------------------------------------------------------------------------------

export const UEP2821 = {
  moveMessage: 'You can only move an instance to a different event while the instance\'s Active Status is Draft or Planning, '
    + 'and the new event\'s Event Status is Planning, Draft or Active.',
  movableTargets: ['Planning', 'Draft', 'Active'],
  lockedInstanceStatuses: ['Active', 'In Progress', 'Completed', 'Cancelled'],
  closedEventStatuses: ['In Progress', 'Completed', 'Cancelled'],
} as const;

// -------------------------------------------------------------------------------------------------
// UEP-2840 — Region picklist
// -------------------------------------------------------------------------------------------------

export const UEP2840 = {
  /** AC 5: alphabetical, Other last (labels). */
  order: ['Boston', 'Florida', 'International', 'Mid-Atlantic', 'Midwest', 'New England', 'New York Tri-state',
    'Northern California', 'Southern', 'Southern California', 'Western', 'Other'],
  newValues: ['New York Tri-state', 'Boston', 'Florida', 'Southern California', 'Northern California'],
  unchanged: ['Mid-Atlantic', 'New England', 'Southern', 'Western', 'International', 'Other'],
  midwest: { value: 'Mid-West', label: 'Midwest', area: 'Chicago, IL' },
  instanceOverrideValue: 'Northern California',
  calendarRegion: 'Boston',
  pickers: [
    { object: 'Summit_Events__c', region: 'Region__c', area: 'Area__c', label: 'Event Region' },
    { object: 'Summit_Events_Instance__c', region: 'Region_Override__c', area: 'Area_Override__c', label: 'Instance Region Override' },
  ],
} as const;

// -------------------------------------------------------------------------------------------------
// UEP-2869 — Responsible Department (Orientation, required)
// -------------------------------------------------------------------------------------------------

export const UEP2869 = {
  field: 'zBU_Responsible_Department__c',
  label: 'Responsible Department',
  newValue: 'Orientation',
  existingValue: 'Annual Giving',
  advancementValue: 'Alumni Relations',
  layouts: ['Summit Event Default Layout', 'Summit Events Layout'],
} as const;
