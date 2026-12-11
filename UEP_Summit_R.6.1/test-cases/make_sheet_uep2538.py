# Builds UEP-2538_CheckIn_Status_Rules_Test_Cases.xlsx in the R.6.1 sheet format.
# Usage (from this folder): python make_sheet_uep2538.py .
# Reuses the header, styles and book() of make_sheets_r61.py (everything above its test-case rows).
import os

_here = os.path.dirname(os.path.abspath(__file__))
_src = open(os.path.join(_here, 'make_sheets_r61.py'), encoding='utf-8').read()
exec(_src[:_src.index("A, M, P, NR = ")])  # noqa: S102 - local trusted file; defines OUT, ENV, book()

A, M, P, NR = 'Automated', 'Manual', 'Pass', 'Not Run'
RUN = 'Automated run 2026-12-01, UEPTest as the automation user (run-tests.cmd r6.1-bugs ueptest): Pass'
SPEC = 'uep-2538-checkin-status-rules.spec.ts'
PRE = ('Throwaway registrations (one per status, some with a session) on FY27 | Winter Alumni Receptions, Networking '
       'Evening (Jan 13 2027), created through the API; staff check-in page /apex/SummitEventsCheckInPage opened as the '
       'automation user')
PRE_K = PRE.replace('staff check-in page /apex/SummitEventsCheckInPage', 'kiosk view /apex/SummitEventsCheckInPage?kiosk=1')
UNDO_OBS = ('OBSERVATION (not in the AC): Undo sets the status to Registered whatever it was before check-in, e.g. a '
            'No-Show, Confirmed or Rescheduled registration checked in by mistake becomes Registered after Undo, not its '
            'old status (seen in the 2026-12-01 run for Confirmed, Attended, Rescheduled and No-Show).')


def a(tc, extra=''):
    return f'{RUN}. Spec: {SPEC} ({tc}){". " + extra if extra else ""}'


ROWS = [
    ('UEP-2538-TC-001', 'Staff search', 'Search tags each result once, lists the ones that can be checked in first, and '
     'shows the status', 'Functional', 'High', PRE,
     '1. Select the Winter event\n2. Search the run\'s last-name token',
     "Every result has exactly one tag: 'Ready to check in' (or 'Checked in') for Registered, Confirmed, Attended, "
     "Rescheduled, No-Show; 'Not available for check-in' for Cancelled, Started, In Progress, Invited, Not Planning to "
     'Attend. The status shows in the line underneath. All can-check-in rows come before the blocked ones.', A, P, a('TC-001')),
    ('UEP-2538-TC-002', 'Staff search', "Each result and the person's card show the date name, day and start time",
     'Functional', 'Medium', PRE, '1. Search the token\n2. Open a result',
     "Each result: 'Networking Evening · Wed, Jan 13 · 6:00 PM'. The card shows the same date name, day and time.",
     A, P, a('TC-002')),
    ('UEP-2538-TC-003', 'Staff blocked', 'A blocked registration has no Check in button for the event or its sessions '
     'and says why', 'Functional', 'High', PRE,
     'Open the card of each blocked status (Cancelled with a session)',
     "Reason shown (Cancelled: \"This registration was cancelled and can't be checked in.\"; others: \"... can't be "
     "checked in\"); no event Check in / Undo button; the session is listed without a Check in button.", A, P, a('TC-003')),
    ('UEP-2538-TC-004', 'Server rule', 'The server refuses event check-in for every blocked status and nothing is saved',
     'Security', 'High', PRE,
     'Call the page\'s checkInEvent remote action directly for each blocked registration (the button is hidden)',
     "Refused with a \"can't be checked in\" reason; Status, Check-In Date/Time and Checked In By unchanged.",
     A, P, a('TC-004')),
    ('UEP-2538-TC-005', 'Server rule', 'The server refuses session check-in on a blocked registration', 'Security',
     'High', PRE, 'Call checkInSession for the Cancelled registration\'s session',
     'Refused; the session stays not checked in.', A, P, a('TC-005')),
    ('UEP-2538-TC-006', 'Staff blocked', 'A blocked registration keeps Undo on a session that was already checked in',
     'Functional', 'Medium', 'Cancelled registration whose session was checked in before it was cancelled',
     '1. Open the card\n2. Click Undo on the session',
     'Session shows Undo (no event Check in); after Undo the session is not checked in and no Check in is offered.',
     A, P, a('TC-006')),
    ('UEP-2538-TC-007', 'Allowed statuses', 'Every allowed status can be checked in, and the check-in can be undone',
     'Functional', 'High', PRE,
     'For Registered, Confirmed, Attended, Rescheduled, No-Show: check in (checkInEvent), then Undo',
     'Check-in succeeds and stamps Check-In Date/Time; Undo succeeds and clears it.', A, P, a('TC-007', UNDO_OBS)),
    ('UEP-2538-TC-008', 'Allowed statuses', 'Staff check in a Registered person and their session, then Undo both',
     'Functional', 'High', PRE,
     '1. Open a Registered card\n2. Check in\n3. Check in the session\n4. Undo the session\n5. Undo check-in',
     'Buttons switch Check in / Undo each time; records: event check-in time set then cleared, status back to '
     'Registered, session checked in then not.', A, P, a('TC-008')),
    ('UEP-2538-TC-009', 'Staff search', 'Same person, same date: the finished registration is listed above the one '
     'abandoned at Started', 'Functional', 'Medium', 'Same name and email, two registrations on the date: Started '
     '(created first) and Registered', 'Search the token',
     'The Registered row is above the Started row.', A, P, a('TC-009')),
    ('UEP-2538-TC-010', 'Wrong event', 'A ticket for a different event does not pull the person up and names their event',
     'Functional', 'High', 'Staff view with FY27 | TEST 2665 | External - standard selected',
     'Type the Winter registration\'s Id (what its QR code holds) in "Scan or enter code" and press Enter',
     "'This ticket is for a different event' naming Winter Alumni Receptions; no card shown.", A, P, a('TC-010')),
    ('UEP-2538-TC-011', 'Staff search', 'Name search only shows registrations for the selected event', 'Functional',
     'Medium', 'Staff view with a different event selected', 'Search the token',
     "'No matching registrations.'; no results.", A, P, a('TC-011')),
    ('UEP-2538-TC-012', 'Kiosk', 'Kiosk: a blocked registration shows the reason, asks for a staff member, and nothing '
     'is checked in', 'Functional', 'High', PRE_K,
     'Enter the code of a Cancelled, then a Started registration',
     "Name + reason + 'Please see a staff member.'; no Confirm check-in button; record unchanged.", A, P, a('TC-012')),
    ('UEP-2538-TC-013', 'Kiosk', 'Kiosk: an allowed registration can confirm check-in', 'Regression', 'Medium', PRE_K,
     '1. Enter a Registered code\n2. Confirm check-in',
     "'You're checked in!'; Check-In Date/Time stamped.", A, P, a('TC-013')),
    ('UEP-2538-TC-014', 'Kiosk', 'Kiosk: a ticket for a different event says so and names the event', 'Functional',
     'High', 'Kiosk with FY27 | TEST 2665 | External - standard selected', 'Enter the Winter registration\'s code',
     "'This ticket is for a different event' naming Winter Alumni Receptions + 'Please see a staff member.'; no Confirm.",
     A, P, a('TC-014')),
    ('UEP-2538-TC-015', 'Joe\'s setup', "Joe's TEST2538 records: Rita and Nora ready first, Cara and Sam not available",
     'Regression', 'Medium', "Joe's EVR-002537..002540 on the Winter event (read only)", 'Search TEST2538',
     "Rita, Nora first with 'Ready to check in'; Cara, Sam after with 'Not available for check-in'; records unchanged.",
     A, P, a('TC-015')),
    ('UEP-2538-TC-016', 'Kiosk', 'Camera QR scan on the kiosk and staff view (blocked and wrong-event ticket)',
     'Functional', 'Medium', 'Device with a camera; printed / on-screen QR codes for a Cancelled and a wrong-event '
     'registration', 'Scan each QR code with the camera',
     'Same results as TC-012 / TC-014 (the camera passes the same code the automated tests type in).', M, NR,
     'Manual: headless browsers have no camera.'),
    ('UEP-2538-TC-017', 'Staff', 'Check-in page inside the Lightning tab (framed view)', 'Regression', 'Low',
     'Summit Events Check-In tab in Lightning', 'Repeat TC-003 and TC-008 from the Lightning tab',
     'Same behaviour as the stand-alone page.', M, NR, 'Manual: the suite opens the page stand-alone.'),
    ('UEP-2538-TC-018', 'Server rule', 'Apex tests SummitEventsCheckInService_TEST cover blocked, allowed, blocked '
     'session and wrong-event scan', 'Unit', 'Medium', 'Deployment', 'Check the Apex test run of PR #404',
     'Tests present and passing.', M, NR, 'Developer / deployment check.'),
]

DATA = [
    ['Jira', 'UEP-2538 User Able to Check In with Cancelled Registration (bug, fix version UEP_Summit_R.6.1, Ready for QA); '
             'PR #404 deployed to UEPTest 2026-11-30'],
    ['Org / user', ENV],
    ['Event / date', 'FY27 | Winter Alumni Receptions | Alumni Relations (a3WVZ000001VHTp2AO), Networking Evening '
                     'S-000499 (a3RVZ000000XR332AG), Jan 13 2027 6:00 PM'],
    ['Other event', 'FY27 | TEST 2665 | External - standard (wrong-event checks)'],
    ['Allowed', 'Registered, Confirmed, Attended, Rescheduled, No-Show'],
    ['Blocked', 'Cancelled, Started, In Progress, Invited, Not Planning to Attend'],
    ['Test data', 'Registrations with last name "QA2538r<run> <status>" and qa.autotest+uep2538.<tag>.<time>@example.com, '
                  'sessions titled "QA2538 session"; deleted after the run (KEEP_TEST_DATA=1 keeps them). Joe\'s TEST2538 '
                  'records are only read.'],
    ['Allure report', 'allure-report-r61-uep2538-final'],
]

book('UEP-2538', 'User Able to Check In with Cancelled Registration',
     'UEP-2538_CheckIn_Status_Rules_Test_Cases.xlsx', ROWS, DATA)
print('ok')
