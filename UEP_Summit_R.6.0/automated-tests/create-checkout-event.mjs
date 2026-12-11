// Creates the R.6.0 ticketed checkout fixture (dtsInstanceId / dtsTickets) in the org behind SF_ORG_ALIAS, for orgs
// that have no Digital Transformation Summit (UEPTest's S-000054). Same shape as DTS: ticketing on, Stripe, guests
// (max 2), the optional donation step ($5/$10/$15/$20), DTS's Additional Info questions (two required, answered by
// checkout.page.ts), sessions, and one instance offering two ticket types ($22 and $13).
// WRITES TO THE ORG. Run it through create-fixtures.mjs (`npm run r6:fixtures -- <org> checkout <YYYY-MM-DD>`), which
// checks the alias points at the named org; SF_ORG_ALIAS and TEMPLATE_EVENT_ID are required here.
import { execSync } from 'node:child_process';

const alias = process.env.SF_ORG_ALIAS;
const TEMPLATE_EVENT_ID = process.env.TEMPLATE_EVENT_ID; // a working ticketed Engage event with a Stripe gateway
if (!alias || !TEMPLATE_EVENT_ID) throw new Error('Set SF_ORG_ALIAS and TEMPLATE_EVENT_ID (use create-fixtures.mjs).');
const date = process.argv[2] ?? '';
if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(`${date}T00:00:00Z`) <= new Date()) {
  throw new Error(`Event date must be a future YYYY-MM-DD, got "${date}"`);
}

export const TICKETS = {
  t2: { name: 'QA R6 Checkout Ticket 2', price: 22 },
  t3: { name: 'QA R6 Checkout Ticket 3', price: 13 },
};

const sf = (cmd) => JSON.parse(execSync(`sf ${cmd} -o ${alias} --json`, {
  encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
})).result;
const base = `${sf('org display').instanceUrl}/services/data/v62.0/`;
const headers = { Authorization: `Bearer ${sf('org auth show-access-token').accessToken}`, 'Content-Type': 'application/json' };
async function api(method, path, body) {
  const res = await fetch(base + path, { method, headers, body: body && JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

const createable = new Set((await api('GET', 'sobjects/Summit_Events__c/describe')).fields.filter((f) => f.createable).map((f) => f.name));
const template = await api('GET', `sobjects/Summit_Events__c/${TEMPLATE_EVENT_ID}`);
if (!template.Ticketing_Enabled__c || !template.Payment_Gateway__c || !template.Donation_Allocation_1__c) {
  throw new Error(`Template ${TEMPLATE_EVENT_ID} must be ticketed, with a payment gateway and a donation allocation.`);
}
const event = Object.fromEntries(Object.entries(template).filter(([k, v]) => createable.has(k) && v !== null && k !== 'OwnerId'));
for (const k of Object.keys(event)) {
  if (/^(Add_Info_Question_|Multi_Level)/.test(k)) event[k] = null;
}
const nl = (...xs) => xs.join('\r\n');
Object.assign(event, {
  Name: 'FY27 | QA R6 Ticketed Checkout | BUTI',
  Event_Name__c: 'QA R6 Ticketed Checkout',
  Event_description__c: '<p>QA fixture for UEP-2807 / UEP-2808 (R.6.0): ticketed checkout with guests, sessions and donation. Do not delete.</p>',
  Event_Short_Listing_Description__c: '<p>QA fixture for R.6.0 checkout tests. Do not delete.</p>',
  Event_Status__c: 'Active',
  Start_Date__c: date,
  End_Date__c: date,
  Multi_Level_Event__c: false,
  Multi_Level_Registration_URL__c: null,
  Ticketing_Enabled__c: true,
  Display_Guest_Registration__c: true,
  Guest_Max_Amount__c: 2,
  Display_Optional_Donation__c: true,
  Donation_Suggested_Amount_List__c: nl('5', '10', '15', '20'),
  Event_Fee_Allocation__c: template.Event_Fee_Allocation__c ?? template.Donation_Allocation_1__c,
  Ask_Phone__c: 'Ask home and mobile',
  Registration_Email_Restriction__c: 'No limit',
  Filter_Category__c: 'Social', // restricted picklist; template values can be retired (SPTest "Graduate", 2026-11-19)
  Session_Selection_Cutoff__c: null,
  Prevent_Session_Time_Overlaps__c: false,
  zBU_Include_In_Email_Content__c: false,
  // Digital Transformation Summit's Additional Info questions (3 and 4 are required; checkout.page.ts answers them).
  Add_Info_Question_Text_1__c: 'What are you most looking forward to about this event?',
  Add_Info_Question_Type_1__c: 'Text area',
  Add_Info_Question_Text_2__c: 'How would you rate your interest in attending this event?',
  Add_Info_Question_Type_2__c: 'Pick-list',
  Add_Info_Question_Pick_List_2__c: nl('Very interested', 'Somewhat interested', 'Neutral', 'Not very interested', 'Not interested at all'),
  Add_Info_Question_Text_3__c: 'What are your expectations from this event?',
  Add_Info_Question_Type_3__c: 'Text area required',
  Add_Info_Question_Text_4__c: 'What is your primary reason for attending this event?',
  Add_Info_Question_Type_4__c: 'Pick-list required',
  Add_Info_Question_Pick_List_4__c: nl('Networking', 'Learning new skills', 'Industry insights', 'Meeting colleagues', 'Exploring opportunities', 'Other'),
  Add_Info_Question_Text_5__c: 'Please share any topics or questions you would like us to address during the event.',
  Add_Info_Question_Type_5__c: 'Text area',
});
const eventId = (await api('POST', 'sobjects/Summit_Events__c/', event)).id;

// The site shows the stored time as-is, so times are written with a Z suffix.
const instanceId = (await api('POST', 'sobjects/Summit_Events_Instance__c/', {
  Event__c: eventId, Instance_Title__c: 'QA R6 Checkout Day', Active_Status__c: 'Active',
  Instance_Start_Date__c: date, Instance_End_Date__c: date,
  Instance_Start_Time__c: '10:00:00.000Z', Instance_End_Time__c: '16:00:00.000Z',
  Instance_Time_Zone__c: 'Eastern Standard Time (America/Panama)',
  Capacity__c: 500, Capacity_Control__c: 'Registrants plus Guests',
})).id;

const session = (title, start, end) => api('POST', 'sobjects/Summit_Events_Appointment_Type__c/', {
  Summit_Events__c: eventId, Restrict_To_Instance_Title__c: instanceId, Appointment_Type_Status__c: 'Active',
  Title__c: title, zBU_Appointment_type_Capacity__c: 200,
  Start_Date__c: date, End_Date__c: date, zBU_Start_Time__c: start, zBU_End_Time__c: end, Location__c: 'Room 101',
});
const sessionA = (await session('QA R6 Checkout Session 1', '10:30:00.000Z', '11:30:00.000Z')).id;
const sessionB = (await session('QA R6 Checkout Session 2', '13:00:00.000Z', '14:00:00.000Z')).id;

const ticket = (t, order) => api('POST', 'sobjects/Summit_Events_Ticket_Type__c/', {
  Event__c: eventId, Event_Instance__c: instanceId, Name: t.name, Price__c: t.price,
  Active__c: true, Display_Order__c: order, Quantity_Available__c: 1000,
});
const ticket2 = (await ticket(TICKETS.t2, 1)).id;
const ticket3 = (await ticket(TICKETS.t3, 2)).id;

console.log(JSON.stringify({ eventId, instanceId, sessionA, sessionB, ticket2, ticket3, dtsTickets: TICKETS }, null, 2));
