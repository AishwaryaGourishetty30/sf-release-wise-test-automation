// Creates the R.6.0 free QA fixture event in the org behind SF_ORG_ALIAS (default Ueptest):
// a live (Active, future) free single-date event with guests on and two sessions, so a registration produces
// guest registrations and session appointments that cancellation must cascade to.
// Usage (normally through create-fixtures.mjs): node UEP_Summit_R.6.0/automated-tests/create-free-event.mjs [YYYY-MM-DD]   → prints the ids; put the instance id in freeEventInstanceId (test-data.ts).
import { execSync } from 'node:child_process';

const alias = process.env.SF_ORG_ALIAS ?? 'Ueptest';
const TEMPLATE_EVENT_ID = process.env.TEMPLATE_EVENT_ID ?? 'a3WVZ000001R1Yv2AK'; // a working Engage event (UEPTest default), used only for its site settings
const date = process.argv[2] ?? '2026-12-18';
if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(`${date}T00:00:00Z`) <= new Date()) {
  throw new Error(`Event date must be a future YYYY-MM-DD, got "${date}"`);
}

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
const event = Object.fromEntries(Object.entries(template).filter(([k, v]) => createable.has(k) && v !== null && k !== 'OwnerId'));
for (const k of Object.keys(event)) {
  if (/^Ask_/.test(k) && k !== 'Ask_If_Parent__c' && k !== 'Ask_Third_Party_Registrant__c') event[k] = 'Do not ask';
  if (/^Add_Info_Question_/.test(k)) event[k] = null;
  if (/^(Event_Fee|Donation_Allocation|Multi_Level)/.test(k)) event[k] = null;
}
Object.assign(event, {
  Name: 'FY27 | QA R.6 Free Registration | Alumni Relations',
  Event_Name__c: 'QA R.6 Free Registration',
  Event_description__c: '<p>QA fixture for the R.6 tests (free registration, guests, two sessions). Do not delete.</p>',
  Event_Short_Listing_Description__c: '<p>QA fixture for the R.6 tests. Do not delete.</p>',
  Event_Footer__c: null,
  Event_Full_Text__c: '<p>This event is full.</p>',
  Event_Status__c: 'Active',
  Start_Date__c: date,
  End_Date__c: date,
  Multi_Level_Event__c: false,
  Multi_Level_Registration_URL__c: null,
  Ticketing_Enabled__c: false,
  Display_Guest_Registration__c: true,
  Guest_Max_Amount__c: 3,
  Display_Optional_Donation__c: false,
  Payment_Gateway__c: null,
  Event_Fee__c: null,
  Registration_Email_Restriction__c: 'No limit',
  Filter_Category__c: 'Social',
  Show_Spots_Remaining__c: true,
  Spots_Remaining_Threshold__c: null,
  Prevent_Session_Time_Overlaps__c: false,
  zBU_Responsible_Department__c: 'Alumni Relations',
  zBU_Include_In_Email_Content__c: false,
});
const eventId = (await api('POST', 'sobjects/Summit_Events__c/', event)).id;

// The site shows the stored time as-is, so times are written with a Z suffix.
const instanceId = (await api('POST', 'sobjects/Summit_Events_Instance__c/', {
  Event__c: eventId, Instance_Title__c: 'Cancellation QA Day', Active_Status__c: 'Active',
  Instance_Start_Date__c: date, Instance_End_Date__c: date,
  Instance_Start_Time__c: '09:00:00.000Z', Instance_End_Time__c: '17:00:00.000Z',
  Instance_Time_Zone__c: 'Eastern Standard Time (America/Panama)',
  Capacity__c: 100, Capacity_Control__c: 'Registrants plus Guests',
})).id;

const session = (title, start, end) => api('POST', 'sobjects/Summit_Events_Appointment_Type__c/', {
  Summit_Events__c: eventId, Restrict_To_Instance_Title__c: instanceId, Appointment_Type_Status__c: 'Active',
  Title__c: title, zBU_Appointment_type_Capacity__c: 50,
  Start_Date__c: date, End_Date__c: date, zBU_Start_Time__c: start, zBU_End_Time__c: end, Location__c: 'Room 101',
});
const sessionA = (await session('Morning Workshop', '10:00:00.000Z', '11:00:00.000Z')).id;
const sessionB = (await session('Afternoon Tour', '14:00:00.000Z', '15:00:00.000Z')).id;
console.log(JSON.stringify({ eventId, instanceId, sessionA, sessionB }, null, 2));
