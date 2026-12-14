// Creates the R.6.0 multi-level QA fixture event and its three levels in the org behind SF_ORG_ALIAS (default Ueptest).
// Settings are cloned from a working multi-level event, then trimmed so the wizard is deterministic.
// Usage (normally through create-fixtures.mjs): node UEP_Summit_R.6.0/automated-tests/create-multilevel-event.mjs   → prints the new ids; put the event id in multiLevelEventId (test-data.ts).
import { execSync } from 'node:child_process';

const alias = process.env.SF_ORG_ALIAS ?? 'Ueptest';
const TEMPLATE_EVENT_ID = process.env.TEMPLATE_EVENT_ID ?? 'a3WVZ000001R1Yv2AK'; // UEPTest default: FY27 | Multi level All Event | BUTI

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
}
const allocations = Object.fromEntries((await api('GET', `query/?q=${encodeURIComponent(
  "SELECT Id, Name FROM Summit_Events_Fee_Allocation__c WHERE Name IN ('Scholarship Fund','Child Support','Girls Education')",
)}`)).records.map((a) => [a.Name, a.Id]));

Object.assign(event, {
  Name: 'FY27 | QA R.6 Multi-Level Guest Fees | Alumni Relations',
  Event_Name__c: 'QA R.6 Multi-Level Guest Fees',
  Event_description__c: '<p>QA fixture for the R.6 tests (guest fees, fee allocation and capacity on a multi-level event). Do not delete.</p>',
  Event_Short_Listing_Description__c: '<p>QA fixture for the R.6 tests. Do not delete.</p>',
  Event_Footer__c: null,
  Event_Full_Text__c: '<p>This event is full.</p>',
  Start_Date__c: '2026-12-14',
  End_Date__c: '2026-12-16',
  Multi_Level_Event__c: true,
  Ticketing_Enabled__c: false,
  Display_Guest_Registration__c: true,
  Guest_Max_Amount__c: 3,
  Display_Optional_Donation__c: false,
  Event_Fee__c: 20,
  Event_Fee_Allocation__c: allocations['Scholarship Fund'],
  Event_Fee_Additional__c: 5,
  Event_Fee_Additional_Allocation__c: allocations['Child Support'],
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
const level = (title, date, start, end, capacity, control, extra = {}) => api('POST', 'sobjects/Summit_Events_Instance__c/', {
  Event__c: eventId, Instance_Title__c: title, Active_Status__c: 'Active',
  Instance_Start_Date__c: date, Instance_End_Date__c: date, Instance_Start_Time__c: start, Instance_End_Time__c: end,
  Instance_Time_Zone__c: 'Eastern Standard Time (America/Panama)', Capacity__c: capacity, Capacity_Control__c: control, ...extra,
});
const L1 = (await level('Level 1 - Morning Keynote', '2026-12-14', '09:00:00.000Z', '11:00:00.000Z', 50, 'Registrants plus Guests')).id;
const L2 = (await level('Level 2 - Afternoon Workshop', '2026-12-15', '13:00:00.000Z', '15:00:00.000Z', 2, 'Registrants plus Guests',
  { Event_Fee_Override__c: 10, Event_Fee_Allocation_Override__c: allocations['Girls Education'] })).id;
const L3 = (await level('Level 3 - Evening Reception', '2026-12-16', '18:00:00.000Z', '20:00:00.000Z', 2, 'Individual Registrants',
  { Event_Fee_Override__c: 15 })).id;
console.log(JSON.stringify({ eventId, L1, L2, L3 }, null, 2));
