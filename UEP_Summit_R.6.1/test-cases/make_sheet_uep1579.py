# Builds UEP-1579_Confirmation_Registration_Number_Test_Cases.xlsx in the R.6.1 sheet format.
# Usage (from this folder): python make_sheet_uep1579.py .   (results: edit STATUS below)
# Reuses the header, styles and book() of make_sheets_r61.py (everything above its test-case rows).
import os
import sys

_here = os.path.dirname(os.path.abspath(__file__))
_src = open(os.path.join(_here, 'make_sheets_r61.py'), encoding='utf-8').read()
exec(_src[:_src.index("A, M, P, NR = ")])  # noqa: S102 - local trusted file; defines OUT, ENV, book()

A, M, P, NR = 'Automated', 'Manual', 'Pass', 'Not Run'
STATUS = {'TC-001': P, 'TC-002': P, 'TC-003': P, 'TC-004': P}
RUN = 'Automated run 2026-12-01, UEPTest as the automation user (run-tests.cmd r6.1-bugs ueptest)'
SPEC = 'uep-1579-confirmation-registration-number.spec.ts'
WINTER = ('Free multi-level event FY27 | Winter Alumni Receptions | Alumni Relations (a3WVZ000001VHTp2AO, UEPTest): '
          'Opening Night Reception 1/12/2027, Networking Evening 1/13/2027, Closing Night Reception 1/14/2027; up to 2 guests')


def a(tc):
    return f'{RUN}: {STATUS[tc]}. Spec: {SPEC} ({tc})'


ROWS = [
    ('UEP-1579-TC-001', 'Multi-level', 'A one-date registration shows its Event Registration Number under the date',
     'Functional', 'High', WINTER,
     '1. Open the multi-level registration page as a guest\n2. Select Opening Night Reception\n3. Fill Your Information, '
     'no guests\n4. Complete registration',
     'Confirmation shows "Event Registration Number: EVR-######" under Opening Night Reception (1/12/2027); the number '
     'is the registration record Name in Salesforce; it is the only number on the page; no Guests section.',
     A, STATUS['TC-001'], a('TC-001')),
    ('UEP-1579-TC-002', 'Multi-level',
     'Three dates with two guests: each date and each guest shows its own number, matching Salesforce', 'Functional',
     'High', WINTER,
     '1. Select all 3 dates\n2. Fill Your Information\n3. Add 2 guests (Gina, Gary)\n4. Complete registration',
     'Registered Events: each date shows its own EVR under it (3). Guests: one block per guest holding that guest\'s '
     'own EVR for each date (2 x 3). The 9 numbers on the page are exactly the 9 registration records (3 host + 6 '
     'guest) in Salesforce, each shown once.', A, STATUS['TC-002'], a('TC-002')),
    ('UEP-1579-TC-003', 'Single date', 'A free single-date registration shows its Event Registration Number',
     'Functional', 'High', 'R.6.0 fixture freeEventInstanceId (UEP-210 QA free event)',
     '1. Register as a guest on the free event\n2. Complete registration',
     'Confirmation shows "Event Registration Number: EVR-######" = the registration record Name.',
     A, STATUS['TC-003'], a('TC-003')),
    ('UEP-1579-TC-004', 'Single date', 'A paid registration shows its Event Registration Number, not a Stripe number',
     'Functional', 'High', 'R.6.0 checkout fixture dtsInstanceId (QA R6 Ticketed Checkout, Stripe test mode)',
     '1. Register with 1 ticket\n2. Pay with the Stripe test card',
     'Confirmation shows the registration\'s EVR number; no Stripe payment id (pi_...) and no Salesforce record Id on '
     'the page.', A, STATUS['TC-004'], a('TC-004')),
    ('UEP-1579-TC-005', 'Salesforce', 'Staff can find the registration by its EVR number in Salesforce',
     'Functional', 'Medium', 'Staff user in Lightning; an EVR number from a confirmation page',
     'Search the EVR number in Salesforce global search',
     'The registration record is found.', M, NR, 'Manual: Lightning global search as a staff user.'),
    ('UEP-1579-TC-006', 'Confirmation', 'Save as PDF keeps the Event Registration Numbers',
     'Usability', 'Low', 'A confirmation page with numbers (TC-002)',
     'Click Save as PDF on the confirmation page',
     'The saved PDF shows each date\'s and each guest\'s Event Registration Number.', M, NR,
     'Manual: the browser print dialog is not automated.'),
]

DATA = [
    ['Jira', 'UEP-1579 (bug) Receipt Number/Event Registration ID Is Not Displayed on the Confirmation Page; '
             'decision 2026-10-10: show "Event Registration Number: EVR-######"; deployed to UEPTest 2026-11-30 (PR #403)'],
    ['Org / user', ENV],
    ['Multi-level event', WINTER],
    ['Single-date events', 'R.6.0 fixtures freeEventInstanceId (free) and dtsInstanceId (paid, Stripe test card)'],
    ['Test data', 'Registrations use qa.autotest+uep1579.<tag>.<time>@example.com (registrant QA AutoTest1579, guests '
                  'Gina / Gary Guest1579) and are deleted after the run (KEEP_TEST_DATA=1 keeps them)'],
]

book('UEP-1579', 'Event Registration Number on the Confirmation Page',
     'UEP-1579_Confirmation_Registration_Number_Test_Cases.xlsx', ROWS, DATA)
print('ok')
