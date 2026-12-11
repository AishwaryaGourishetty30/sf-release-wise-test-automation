// Creates the R.6.0 custom-questions QA event (UEP-1305 / UEP-1308 / UEP-1309 / UEP-2705) in the org behind
// SF_ORG_ALIAS (default Ueptest): a live, free, single-date event with guests on (max 3) and one custom question
// of every type the registration page shows, a two-level show-when chain, a required-when rule whose deciding
// question comes later in the form, hidden questions with and without a Default Value, and questions for the
// registrant only, guests only, and both.
// Usage: node UEP_Summit_R.6.0/automated-tests/create-fixtures.mjs <ueptest|sptest> questions [YYYY-MM-DD]
//   (sets SF_ORG_ALIAS / TEMPLATE_EVENT_ID from test-data.ts) → prints the ids; paste them into that org's fixtures
//   (questionsEventId, questionsInstanceId) in test-data.ts.
import { execSync } from 'node:child_process';

// No default org: run it through create-fixtures.mjs, which sets SF_ORG_ALIAS and checks it points at the named org.
const alias = process.env.SF_ORG_ALIAS;
if (!alias) throw new Error('Run this through: npm run r6:fixtures -- <ueptest|sptest> questions [YYYY-MM-DD]');
const TEMPLATE_EVENT_ID = process.env.TEMPLATE_EVENT_ID ?? 'a3WVZ000001R1Yv2AK'; // a working Engage event (UEPTest default), used only for its site settings
const date = process.argv[2] ?? '2026-12-17';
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
  Name: 'FY27 | QA R6.0 Custom Questions | Alumni Relations',
  Event_Name__c: 'QA R6.0 Custom Questions',
  Event_description__c: '<p>QA event for UEP-1305 / UEP-1308 / UEP-1309 / UEP-2705 (custom questions). Do not delete.</p>',
  Event_Short_Listing_Description__c: '<p>QA event for R.6.0 custom questions. Do not delete.</p>',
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
  Show_Spots_Remaining__c: false,
  Prevent_Session_Time_Overlaps__c: false,
  zBU_Responsible_Department__c: 'Alumni Relations',
  zBU_Include_In_Email_Content__c: false,
});
const eventId = (await api('POST', 'sobjects/Summit_Events__c/', event)).id;

const instanceId = (await api('POST', 'sobjects/Summit_Events_Instance__c/', {
  Event__c: eventId, Instance_Title__c: 'Custom Questions QA Day', Active_Status__c: 'Active',
  Instance_Start_Date__c: date, Instance_End_Date__c: date,
  Instance_Start_Time__c: '09:00:00.000Z', Instance_End_Time__c: '17:00:00.000Z',
  Instance_Time_Zone__c: 'Eastern Standard Time (America/Panama)',
  Capacity__c: 200, Capacity_Control__c: 'Registrants plus Guests',
})).id;

const ids = {};
async function question(key, fields) {
  ids[key] = (await api('POST', 'sobjects/Summit_Events_Question__c/', {
    Event__c: eventId, Is_Visible__c: true, Required__c: false, Display_Style__c: 'Full width', ...fields,
  })).id;
}
const BOTH = 'Registrant and Guest';

await question('dining', {
  Display_Order__c: 10, Question_Label__c: "Will you be joining us for dinner?", Question_Field_Type__c: 'Picklist', Picklist_Values__c: 'Yes\nNo',
  Map_to_Field__c: 'zBU_Dining_Needs__c', Registrant_Type__c: BOTH, Required__c: true, Display_Style__c: 'Half width',
  Help_Text__c: 'Tell us if you have any dining needs.', Instructions__c: '<p>QA instructions: dining questions follow.</p>',
});
await question('nut', {
  Display_Order__c: 20, Question_Label__c: "Do you have a food allergy?", Question_Field_Type__c: 'Checkbox',
  Map_to_Field__c: 'zBU_Nut_Allergy__c', Registrant_Type__c: BOTH, Controlling_Question__c: ids.dining, Controlling_Logic__c: 'yes',
});
await question('nutDetails', {
  Display_Order__c: 30, Question_Label__c: "Please describe your food allergy", Question_Field_Type__c: 'Text Area',
  Map_to_Field__c: 'zBU_Nut_Allergy_Details__c', Registrant_Type__c: BOTH, Required__c: true,
  Controlling_Question__c: ids.nut, Controlling_Logic__c: 'Checked',
});
await question('emergencyName', {
  Display_Order__c: 40, Question_Label__c: 'Emergency Contact Name', Question_Field_Type__c: 'Textbox',
  Map_to_Field__c: 'zBU_Emergency_Contact_Name__c', Registrant_Type__c: BOTH, Required__c: true,
});
await question('emergencyPhone', {
  Display_Order__c: 50, Question_Label__c: 'Emergency Contact Phone', Question_Field_Type__c: 'Phone',
  Map_to_Field__c: 'zBU_Emergency_Contact_Phone__c', Registrant_Type__c: BOTH, Display_Style__c: 'Third width',
});
await question('tour', {
  Display_Order__c: 55, Question_Label__c: "I'd like to join the campus tour", Question_Field_Type__c: 'Checkbox',
  Map_to_Field__c: 'zBU_Interested_In_Campus_Tour__c', Registrant_Type__c: BOTH,
});
// Required when the later Campus Tour box is ticked: Display Order doesn't matter for required-when.
await question('accommodation', {
  Display_Order__c: 65, Question_Label__c: "Accessibility needs for the tour", Question_Field_Type__c: 'Text Area',
  Map_to_Field__c: 'zBU_Accommodation_Details__c', Registrant_Type__c: BOTH,
  zBU_Required_When_Question__c: ids.tour, zBU_Required_When_Answer__c: 'Checked',
});
await question('dob', {
  Display_Order__c: 60, Question_Label__c: 'Date of Birth', Question_Field_Type__c: 'Date',
  Map_to_Field__c: 'Registrant_Date_of_Birth__c', Registrant_Type__c: 'Registrant',
});
await question('otherEmail', {
  Display_Order__c: 70, Question_Label__c: "Alternate Email Address", Question_Field_Type__c: 'Email',
  Map_to_Field__c: 'Registrant_Other_Email__c', Registrant_Type__c: 'Registrant',
});
await question('shirt', {
  Display_Order__c: 80, Question_Label__c: 'T-Shirt Size', Question_Field_Type__c: 'Picklist', Picklist_Values__c: 'S\nM\nL\nXL',
  Map_to_Field__c: 'Registrant_Name_Tag__c', Registrant_Type__c: 'Registrant',
});
await question('gender', {
  Display_Order__c: 85, Question_Label__c: 'Gender', Question_Field_Type__c: 'Picklist', Existing_Picklist_Values__c: 'Registrant_Gender__c',
  Map_to_Field__c: 'Registrant_Gender__c', Registrant_Type__c: 'Registrant',
});
await question('years', {
  Display_Order__c: 88, Question_Label__c: "Graduation Year", Question_Field_Type__c: 'Textbox',
  Map_to_Field__c: 'Group_Number__c' /* Answer_N_Numeric are overwritten by SummitEventsContactMatching */, Registrant_Type__c: 'Registrant',
});
await question('hiddenDefault', {
  Display_Order__c: 90, Question_Label__c: "Registration Source (hidden)", Question_Field_Type__c: 'Textbox', Is_Visible__c: false,
  Default_Value__c: 'QA hidden default', Map_to_Field__c: 'Registrant_Company_Organization__c', Registrant_Type__c: 'Registrant',
});
await question('hiddenNoDefault', {
  Display_Order__c: 95, Question_Label__c: "Internal Notes (hidden)", Question_Field_Type__c: 'Textbox', Is_Visible__c: false,
  Map_to_Field__c: 'Registrant_Title__c', Registrant_Type__c: 'Registrant',
});
await question('guestNotes', {
  Display_Order__c: 100, Question_Label__c: "Guest's relationship to you", Question_Field_Type__c: 'Text Area',
  Map_to_Field__c: 'Dietary_Ristrictions__c', Registrant_Type__c: 'Guest', Required__c: true,
});

console.log(JSON.stringify({ eventId, instanceId, questions: ids }, null, 2));

