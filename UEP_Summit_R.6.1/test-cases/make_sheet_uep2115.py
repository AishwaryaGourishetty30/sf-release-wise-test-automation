# Builds UEP-2115_Donation_Event_Export4_Test_Cases.xlsx in the R.6.1 sheet format.
# Usage (from this folder): python make_sheet_uep2115.py .
# Reuses the header, styles and book() of make_sheets_r61.py (everything above its test-case rows).
import os

_here = os.path.dirname(os.path.abspath(__file__))
_src = open(os.path.join(_here, 'make_sheets_r61.py'), encoding='utf-8').read()
exec(_src[:_src.index("A, M, P, NR = ")])  # noqa: S102 - local trusted file; defines OUT, ENV, book()

A, M, P, NR = 'Automated', 'Manual', 'Pass', 'Not Run'
RUN = 'Automated run 2026-12-01, UEPTest as the automation user (run-tests.cmd uep-2115 ueptest): Pass'
SPEC = 'uep-2115-donation-event-export4.spec.ts'
PRE_G = ('Ticketed checkout fixture (dtsInstanceId: QA R6 Ticketed Checkout, 2027-06-30) with the donation step '
         '($5/$10/$15/$20) and Stripe test mode; logged-out guest on /engage')
PRE_A = 'Automation user with API access to Summit Events Fee / Registration and the Advancement Events reports'


def a(tc):
    return f'{RUN}. Spec: {SPEC} ({tc})'


ROWS = [
    ('UEP-2115-TC-001', 'Donation line event',
     'A gift made during registration shows the event on its donation line (AC 1, AC 7)', 'Functional', 'High', PRE_G,
     '1. Open the event registration page as a guest\n2. Fill Your Information, go through Guests and Sessions\n'
     '3. Choose 1 ticket\n4. On the Donation step pick $10\n5. Go on to Billing (payment) and stop there',
     "One Optional Donation line of $10 with a fund; its Summit Events (Event) = the registration's Event; "
     'registration Status = Started. The ticket fee line also shows the event.', A, P, a('TC-001')),
    ('UEP-2115-TC-002', 'Donation line event',
     'Changing the gift amount before paying keeps the event on the new donation line (AC 2)', 'Functional', 'High',
     'TC-001 registration at the Billing step',
     '1. Go Back to the Donation step\n2. Pick $15\n3. Go on to Billing again',
     "Only one Optional Donation line, now $15, showing the registration's Event; registration still Started.",
     A, P, a('TC-002')),
    ('UEP-2115-TC-003', 'Export 4',
     'Export 4 leaves out the gift of a registration still in Started (AC 5, AC 7)', 'Functional', 'High',
     'TC-001/002 registration left at the payment step',
     '1. Run BBEC Export 4 - Event Donations with its 3 "modified YESTERDAY" filters widened and a filter on the test '
     'registration (run-time only, nothing saved)\n2. Control: the same run with the Status filter neutralised',
     'Step 1: 0 rows. Step 2: 1 row for the registration (Status Started), so the status filter is what leaves it out.',
     A, P, a('TC-003')),
    ('UEP-2115-TC-004', 'Donation line event',
     'A paid gift shows the event on its donation line and the registration leaves Started (AC 1, AC 8)', 'Functional',
     'High', PRE_G,
     '1. Register as a guest with 1 ticket and a $5 gift\n2. Pay with the Stripe test card\n3. Check the records',
     'Registration Confirmed; status no longer Started; the $5 Optional Donation line shows the Event and is linked '
     'to the payment.', A, P, a('TC-004')),
    ('UEP-2115-TC-005', 'Export 4',
     'Export 4 shows the paid gift with amount, fund, payment, registrant and event (AC 6, AC 8)', 'Functional', 'High',
     'TC-004 paid registration',
     'Run Export 4 (dates widened, filtered to the test registration)',
     "Exactly 1 row: amount $5, fund = the donation line's allocation, payment name / status / Stripe transaction ID, "
     "registration and status, registrant first and last name, event Id = the registration's event, event name "
     'not blank.', A, P, a('TC-005')),
    ('UEP-2115-TC-006', 'Export 4',
     'Export 4 filters out Started registrations, ANDed with the other filters (AC 5)', 'Configuration', 'High', PRE_A,
     'Read the Export 4 report definition (Analytics API describe)',
     'Filter 1: Event Fee Type equals Optional Donation; filter 5: Registration Status not equal to Started; logic '
     '1 AND 5 AND (2 OR 3 OR 4) or the equivalent 1 AND (2 OR 3 OR 4) AND 5 (UEPTest has the latter); folder '
     'Advancement Events.', A, P, a('TC-006')),
    ('UEP-2115-TC-007', 'Export 4',
     'Export 4 has no Started gift and every gift on a finished registration (AC 5, AC 6)', 'Data', 'High', PRE_A,
     '1. Run Export 4 with the date filters widened to all dates\n'
     '2. Count Optional Donation lines whose registration is not Started (SOQL)',
     'No row with Status Started; row count = SOQL count (no paid gift dropped). UEPTest 2026-12-01: 219 rows = '
     '374 donation lines - 155 on Started registrations.', A, P, a('TC-007')),
    ('UEP-2115-TC-008', 'Export 4',
     'Export 4 still has the amount, fund, payment, registrant and event columns (AC 6)', 'Regression', 'Medium', PRE_A,
     'Read the Export 4 detail columns',
     'Columns include Event Fee, Fee Allocation name + fund number, payment name / status / amount / donation amount / '
     'transaction ID, registration name + status, registrant first / last name, BUID, event Id and event name.',
     A, P, a('TC-008')),
    ('UEP-2115-TC-009', 'Back-fill',
     "No donation line has a blank event, and each shows its registration's event (AC 3)", 'Data', 'High', PRE_A,
     "1. Count Optional Donation lines with a blank Summit Events\n2. Compare each line's Summit Events with its "
     "registration's Event",
     '0 blank; 0 mismatches. UEPTest 2026-12-01: 374 lines checked (the story counted 363 blank before the back-fill).',
     A, P, a('TC-009')),
    ('UEP-2115-TC-010', 'Back-fill',
     '"Donation Missing Event Name" shows no donation without an event name (AC 4)', 'Data', 'Medium', PRE_A,
     'Run the report "Donation Missing Event Name" (Advancement Events folder)',
     'No row with a blank event / event name.', A, P,
     a('TC-010') + '. OBSERVATION: AC 4 says the report "returns 0 rows", but the report is filtered to two '
     'registrations (EVR-001627, EVR-001634), not to blank events, so it still returns 5 rows (their fee lines), all '
     'now WITH an event name. The test reads AC 4 as "0 rows with a blank event". Confirm with the story owner, or add '
     'a "Summit Events equals blank" filter to the report.'),
    ('UEP-2115-TC-011', 'Donation line event',
     'Changing the fund before paying keeps the event on the new donation line (AC 2)', 'Functional', 'Medium',
     'An event with 2+ donation allocations (Donation_Allocation_1..5__c) and the donation step on',
     '1. Register as a guest, pick a gift and fund A, go to Billing\n2. Go Back, pick fund B, go to Billing',
     'One Optional Donation line with fund B, showing the event.', M, NR,
     'Manual: the checkout fixture event has one fund only; automating it needs a second allocation on a fixture event.'),
    ('UEP-2115-TC-012', 'Back-fill', 'The clean-up runs in every org the release goes to (AC 3)', 'Deployment', 'High',
     'Release deployed to SPTest / Production',
     'Run the suite there (run-tests.cmd uep-2115 sptest), or the TC-009 / TC-010 checks',
     '0 donation lines with a blank event in each org.', M, NR,
     'TC-009 is org-independent: rerun in SPTest / Production after the deployment.'),
    ('UEP-2115-TC-013', 'Export 4', "A day's Export 4 output matches Stripe after the release (risk mitigation)",
     'Reconciliation', 'Medium', 'Production, first day after the release',
     "Compare the gifts on one day's Export 4 output with that day's Stripe donation charges",
     'Every Export 4 gift has a Stripe charge; no unpaid gift on the export.', M, NR,
     'Post-release check in Production (needs Stripe dashboard access).'),
]

DATA = [
    ['Jira', 'UEP-2115 Donation records show their event, and only paid gifts reach Advancement - Advancement '
             '(fix version UEP_Summit_R.6.1, status Ready for Release)'],
    ['Org / user', ENV],
    ['Fixture', 'FY27 | QA R6 Ticketed Checkout | BUTI (event a3WVZ000001VI1h2AG), instance a3RVZ000000XRpR2AW on '
                '2027-06-30; tickets QA R6 Checkout Ticket 2 ($22) / 3 ($13). Created 2026-12-01 because DTS S-000054 '
                'closed on 2026-11-30.'],
    ['Gifts', 'Abandoned $10, changed to $15 (left at Billing); paid $5 with the Stripe test card'],
    ['Reports', 'BBEC Export 4 - Event Donations (BBEC_Export_4_Event_Donations), Donation Missing Event Name '
                '(Donation_Missing_Event_Name_7zb), folder Advancement Events'],
    ['Fields', 'Summit_Events_Fee__c.Summit_Events__c (Event), Event_Fee_Type__c = Optional Donation, '
               'Event_Registration__r.Status__c'],
    ['Test data', 'Registrations use qa.autotest+uep2115.<tag>.<time>@example.com and are deleted after the run '
                  '(KEEP_TEST_DATA=1 keeps them)'],
    ['Allure report', 'allure-report-r6-ueptest-20261201-0904'],
]

book('UEP-2115', 'Donation Records Show Their Event, Only Paid Gifts Reach Advancement',
     'UEP-2115_Donation_Event_Export4_Test_Cases.xlsx', ROWS, DATA)
print('ok')
