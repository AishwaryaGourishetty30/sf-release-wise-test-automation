import sys
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

OUT = sys.argv[1]
RUN = 'Automated run 2026-11-30, UEPTest as the automation user (run-tests.cmd r6.1 ueptest)'
ENV = 'Salesforce UEPTest (TEST_ENV=ueptest), automation user via JWT'
HEAD = ['Test Case ID', 'Story', 'Story Title', 'Area', 'Test Case Title', 'Type', 'Priority', 'Preconditions',
        'Test Steps', 'Expected Result', 'Execution', 'Status', 'Actual Result / Notes']
WIDTH = [10, 14, 30, 15, 42, 11, 10, 48, 50, 56, 12, 11, 48]
thin = Side(style='thin')
BORDER = Border(left=thin, right=thin, top=thin, bottom=thin)
FILL = {'Pass': 'C6EFCE', 'Fail': 'FFC7CE', 'Not Run': 'FFEB9C'}


def book(story, title, fname, rows, data):
    wb = Workbook()
    ws = wb.active
    ws.title = 'Test Cases'
    ws['A1'] = f'Test Case Reference Sheet – {story} {title}'
    ws['A1'].font = Font(bold=True, size=14)
    for i, h in enumerate(HEAD, 1):
        c = ws.cell(row=3, column=i, value=h)
        c.fill = PatternFill('solid', fgColor='CC0000')
        c.font = Font(bold=True, color='FFFFFF')
        c.alignment = Alignment(wrap_text=True, horizontal='center', vertical='center')
        c.border = BORDER
    for r, (tc, area, name, typ, pri, pre, steps, exp, execu, status, notes) in enumerate(rows, 4):
        vals = [tc, story, title, area, name, typ, pri, pre, steps, exp, execu, status, notes]
        for i, v in enumerate(vals, 1):
            c = ws.cell(row=r, column=i, value=v)
            c.alignment = Alignment(wrap_text=True, vertical='top')
            c.border = BORDER
            if i == 12 and v in FILL:
                c.fill = PatternFill('solid', fgColor=FILL[v])
    for i, w in enumerate(WIDTH):
        ws.column_dimensions[chr(65 + i)].width = w
    ws.freeze_panes = 'A4'
    ws.auto_filter.ref = f'A3:M{3 + len(rows)}'
    d = wb.create_sheet('Test Data')
    d.append(['Item', 'Value'])
    for c in d[1]:
        c.font = Font(bold=True)
    for row in data:
        d.append(row)
    d.column_dimensions['A'].width = 24
    d.column_dimensions['B'].width = 110
    for row in d.iter_rows(min_row=2):
        for c in row:
            c.alignment = Alignment(wrap_text=True, vertical='top')
    wb.save(f'{OUT}/{fname}')


A, M, P, NR = 'Automated', 'Manual', 'Pass', 'Not Run'
SPEC1 = 'uep-1236-person-visibility-groups.spec.ts'
SPEC2 = 'uep-2894-visibility-control-fields.spec.ts'


def r1(tc):
    return f'{RUN}. Spec: {SPEC1} ({tc})'


def r2(tc):
    return f'{RUN}. Spec: {SPEC2} ({tc})'


U1236 = [
    ('TC-001', 'Value set', 'The Visibility Groups list exists with the label and description in the AC', 'Positive', 'High', ENV,
     '1. Tooling query GlobalValueSet zBU_Visibility_Groups\n2. Compare MasterLabel and Description',
     'Label "Visibility Groups"; description word for word: "BU school and program codes used to limit who can see Summit events, dates, sessions and ticket types. Shared by Visibility Integration (written by BUEPx) and Visibility Manual (set by staff) on the Person Account."',
     A, P, r1('UEP-1236-TC-001')),
    ('TC-002', 'Value set', 'The list has exactly the 25 values: API name = school code, label = school name, all active', 'Positive', 'High', ENV,
     '1. Read the value set values\n2. Describe Contact.zBU_Visibility_Integration__c picklist values\n3. Compare with the 25 AC values',
     '25 active values; each API name is the school code and its label the school name exactly as in the AC (e.g. CAS = College of Arts and Sciences, MED = Chobanian & Avedisian School of Medicine).',
     A, P, r1('UEP-1236-TC-002')),
    ('TC-003', 'Value set', 'The 5 legacy schools and the staff-only Additional Program (ADDL) are on the list; UGRD is not', 'Positive', 'Medium', ENV,
     '1. Describe the picklist values\n2. Look for GSM, SMG, SON, PIA, UNI, ADDL and UGRD',
     'GSM, SMG, SON, PIA, UNI and ADDL are active values; the career code UGRD is not a value.',
     A, P, r1('UEP-1236-TC-003')),
    ('TC-004', 'Fields', 'Visibility Integration and Visibility Manual are restricted multi-selects on the Visibility Groups list, 4 visible lines, on Contact and Person Account', 'Positive', 'High', ENV,
     '1. Describe Contact zBU_Visibility_Integration__c / zBU_Visibility_Manual__c\n2. Read field metadata (value set, visible lines)\n3. Describe Account __pc fields',
     'Labels "Visibility Integration" / "Visibility Manual"; type multi-select; restricted; value set zBU_Visibility_Groups; 4 visible lines; both __pc fields exist on Person Account.',
     A, P, r1('UEP-1236-TC-004')),
    ('TC-005', 'Fields', 'Help text is word for word as written in the AC', 'Positive', 'Medium', ENV,
     '1. Tooling query CustomField InlineHelpText for both fields',
     'Integration: "Set by the integration. To give this person a value by hand, use Visibility Manual."  Manual: "Add a value here to let this person see events, sessions and tickets limited to that group."',
     A, P, r1('UEP-1236-TC-005') + '. Mutation check: a changed expected help text makes this test fail.'),
    ('TC-006', 'Fields', 'Descriptions are word for word as written in the AC', 'Positive', 'Medium', ENV,
     '1. Tooling query CustomField Description for both fields',
     'Both descriptions match the AC table word for word.',
     A, P, r1('UEP-1236-TC-006')),
    ('TC-007', 'Field access', 'Only BUEPx edits Visibility Integration; Summit Events Admin reads it and edits Visibility Manual', 'Positive', 'High', ENV,
     '1. Query FieldPermissions for both fields\n2. List holders with Edit on Visibility Integration\n3. Check Summit_Events_Admin read/edit',
     'Edit on Visibility Integration: BUEPX_Integration only. Summit_Events_Admin: read-only on Integration; read + edit on Manual.',
     A, P, r1('UEP-1236-TC-007') + '. Observation: BU_Summit_Users also has Edit on Visibility Manual (the AC names admin field access only); confirm this is intended.'),
    ('TC-008', 'Page', 'The Person Account page has an Event Visibility section with both fields; Visibility Integration is read-only', 'Positive', 'High', ENV,
     '1. Read Lightning record page Account_Record_Page1 (Dynamic Forms)\n2. Find the "Event Visibility" field section\n3. Check fields and UI behavior',
     '"Event Visibility" section holds zBU_Visibility_Integration__pc (read-only) and zBU_Visibility_Manual__pc (editable).',
     A, P, r1('UEP-1236-TC-008')),
    ('TC-009', 'Data', 'A person can carry several values across Visibility Integration and Visibility Manual', 'Positive', 'High', ENV + '; throwaway Person Account created by the test',
     '1. Create a Person Account\n2. Set Integration = CAS;ENG and Manual = ADDL;LAW\n3. Read back',
     'Both fields keep all their values (CAS, ENG / ADDL, LAW).',
     A, P, r1('UEP-1236-TC-009')),
    ('TC-010', 'Data', 'Changing Visibility Manual leaves Visibility Integration as it was', 'Positive', 'Medium', 'TC-009 person',
     '1. Set Manual = BU1\n2. Read back both fields',
     'Manual = BU1; Integration still CAS;ENG.',
     A, P, r1('UEP-1236-TC-010')),
    ('TC-011', 'Data', 'A value that is not on the Visibility Groups list is refused', 'Negative', 'Medium', 'TC-009 person',
     '1. Save "ZZZ" in each field',
     'Save refused: "bad value for restricted picklist field".',
     A, P, r1('UEP-1236-TC-011')),
    ('TC-012', 'Setup', 'Adding a new value is one setup step on the Visibility Groups list, with no code change', 'Positive', 'Low', 'Sandbox admin; a change-controlled window',
     '1. Setup > Picklist Value Sets > Visibility Groups > New value\n2. Open Visibility Manual on a Person Account and Visibility Control on an Event',
     'The new value is offered on every field that uses the list, without a deployment. Remove the value afterwards.',
     M, NR, 'Not automated: it changes shared org setup. Run manually if needed.'),
    ('TC-013', 'Field access', 'Staff (Summit Events Admin) cannot change Visibility Integration in the UI', 'Negative', 'Medium', 'A staff user with Summit Events Admin, not BUEPx',
     '1. Log in as the staff user\n2. Open a Person Account > Event Visibility\n3. Try to edit Visibility Integration',
     'Visibility Integration shows but cannot be edited; Visibility Manual can be edited.',
     M, NR, 'Needs a staff test user; the automation user has integration access. Metadata side covered by TC-007 / TC-008.'),
    ('TC-014', 'Regression', 'Adding the fields changes no page, listing or registration while no event enforces visibility', 'Positive', 'High', ENV,
     'See UEP-2894 TC-012 / TC-013',
     'Events list and registration work as before.',
     A, P, 'Covered by UEP-2894-TC-012 and TC-013 (same run).'),
]

U2894 = [
    ('TC-001', 'Fields', 'All five fields exist with the label and type in the AC', 'Positive', 'High', ENV,
     '1. Describe Summit_Events__c, Summit_Events_Instance__c, Summit_Events_Appointment_Type__c, Summit_Events_Ticket_Type__c',
     'Event: Visibility Control (multi-select), Enforce Visibility (checkbox). Instance: Visibility Control Override (multi-select). Session type and ticket type: Visibility Control (multi-select).',
     A, P, r2('UEP-2894-TC-001')),
    ('TC-002', 'Fields', 'The four multi-selects use the Visibility Groups list (25 values, restricted, 4 visible lines)', 'Positive', 'High', ENV,
     '1. Describe each multi-select\n2. Read field metadata',
     'Each uses value set zBU_Visibility_Groups (from UEP-1236), 25 active values, restricted, 4 visible lines.',
     A, P, r2('UEP-2894-TC-002')),
    ('TC-003', 'Fields', 'Help text is word for word as written in the AC', 'Positive', 'Medium', ENV,
     '1. Tooling query InlineHelpText per field',
     'All five help texts match the AC table.',
     A, P, r2('UEP-2894-TC-003')),
    ('TC-004', 'Fields', 'Descriptions are word for word as written in the AC', 'Positive', 'Medium', ENV,
     '1. Tooling query Description per field',
     'All five descriptions match the AC table.',
     A, P, r2('UEP-2894-TC-004')),
    ('TC-005', 'Default', 'Enforce Visibility defaults to unchecked and is unchecked on every existing event', 'Positive', 'High', ENV,
     '1. Describe default value\n2. COUNT() events with Enforce_Visibility__c = true',
     'Default false; 0 events have it checked.',
     A, P, r2('UEP-2894-TC-005') + '. Will fail once later stories (UEP-2895 / 1498 / 1237) are tested with enforcement on; re-baseline then.'),
    ('TC-006', 'Default', 'A new event saved without touching Enforce Visibility has it unchecked', 'Positive', 'High', ENV + '; throwaway QAR6A event',
     '1. Create an event without the field\n2. Read Enforce_Visibility__c',
     'false',
     A, P, r2('UEP-2894-TC-006')),
    ('TC-007', 'Field access', 'Event managers (Summit Events Admin) can read and edit all five fields', 'Positive', 'High', ENV,
     '1. Query FieldPermissions for the five fields',
     'Summit_Events_Admin has read + edit on each.',
     A, P, r2('UEP-2894-TC-007')),
    ('TC-008', 'Field access', 'Guests and registrants get no access to the five fields', 'Negative', 'High', ENV,
     '1. Query FieldPermissions\n2. Look for guest / external profiles or community / customer / partner licences',
     'No grant to a site guest or external user.',
     A, P, r2('UEP-2894-TC-008')),
    ('TC-009', 'Page', 'The fields are on the pages event managers use, editable', 'Positive', 'High', ENV,
     '1. Event: Lightning page Summit_Events_Record_Page\n2. Instance: Summit Events Instance Default Layout\n3. Session type: Summit Events Appointment Default Layout\n4. Ticket type: Summit Events Ticket Type Layout',
     'Each field is on its page and editable.',
     A, P, r2('UEP-2894-TC-009')),
    ('TC-010', 'Data', 'Each multi-select saves and reads back several groups; Enforce Visibility can be checked and unchecked', 'Positive', 'High', ENV + '; throwaway event, instance, session type, ticket type',
     '1. Save CAS;ENG on each multi-select\n2. Toggle Enforce Visibility true / false\n3. Read back',
     'Values saved as entered; the checkbox saves both ways.',
     A, P, r2('UEP-2894-TC-010')),
    ('TC-011', 'Data', 'A value that is not on the Visibility Groups list is refused on every multi-select', 'Negative', 'Medium', 'TC-010 records',
     '1. Save "ZZZ" on each multi-select',
     'Refused: "bad value for restricted picklist field".',
     A, P, r2('UEP-2894-TC-011')),
    ('TC-012', 'Switch off', 'Advancement /engage: an event with visibility groups but Enforce Visibility unchecked is listed for a guest', 'Positive', 'High', ENV + '; throwaway event (Visibility Control CAS;ENG, instance override LAW, session type CAS;ENG), logged out',
     '1. Open /engage/events as a guest\n2. Page to the event month',
     'The event card is shown, as today.',
     A, P, r2('UEP-2894-TC-012')),
    ('TC-013', 'Switch off', 'Guest registration still opens for that event', 'Positive', 'High', 'TC-012 event, logged out',
     '1. Open events/register?instanceId=<instance>',
     'The registration form (First Name) shows.',
     A, P, r2('UEP-2894-TC-013')),
    ('TC-014', 'Switch off', 'A guest registers end to end on that event, choosing the session that has visibility groups', 'Positive', 'High', 'TC-012 event and its session type (Visibility Control CAS;ENG), logged out',
     '1. Open events/register?instanceId=<instance>\n2. Enter name and email\n3. Choose the session, click through to Complete registration\n4. Check the registration in Salesforce',
     '"Registration Confirmed!"; the session is offered; Salesforce has the registration on the test instance, status Registered, with the chosen session.',
     A, P, r2('UEP-2894-TC-014')),
    ('TC-015', 'Switch off', 'Law and Medicine listings work as today', 'Positive', 'Medium', 'Law and Medicine listing page URLs',
     '1. Open the Law and Medicine listing pages as a guest\n2. Compare with before the release',
     'Same events listed; nothing hidden.',
     M, NR, 'Listing URLs are not known to the suite yet: share them to automate.'),
    ('TC-016', 'Switch off', 'A paid ticket checkout works as today', 'Positive', 'High', 'Ticketed event with Stripe test mode',
     '1. Register as a guest and buy a paid ticket',
     'Checkout completes; payment recorded.',
     A, NR, 'Covered by the R.6.0 regression suite uep-2807 (npm run test:r6 -- --project=uep-2807); not part of this run.'),
]

COMMON = [
    ['Org', 'UEPTest (bostonuniversity-b--ueptest): all fields, value set, access and pages deployed (checked 2026-11-30). SPTest: not deployed yet, so the suite skips there.'],
    ['Run', 'npm run test:r6.1 (org from TEST_ENV) | npm run test:r6.1:ueptest | npm run test:r6.1:sptest'],
    ['Test data', 'Throwaway QAR6A events / instances / session types / ticket types and AutoTest R61 Person Accounts (qa.autotest+r61...@example.com), deleted after the run (KEEP_TEST_DATA=1 keeps them). Checked: none left after the 2026-11-30 run.'],
]
book('UEP-1236', 'Visibility Control - Visibility Groups on the Person Account',
     'UEP-1236_Visibility_Groups_Person_Account_Test_Cases.xlsx', U1236,
     [['Jira', 'UEP-1236, status Ready for Release, December fields and security release (no fix version yet)']] + COMMON)
book('UEP-2894', 'Visibility Control - Visibility Fields on Events, Dates, Sessions and Ticket Types',
     'UEP-2894_Visibility_Control_Fields_Test_Cases.xlsx', U2894,
     [['Jira', 'UEP-2894, status Ready for Release, December fields and security release (no fix version yet)']] + COMMON)
print('ok')
