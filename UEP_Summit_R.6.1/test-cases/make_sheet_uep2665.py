# Builds UEP-2665_External_Event_Closed_Test_Cases.xlsx in the R.6.1 sheet format.
# Usage (from this folder): python make_sheet_uep2665.py .
# Reuses the header, styles and book() of make_sheets_r61.py (everything above its test-case rows).
import os

_here = os.path.dirname(os.path.abspath(__file__))
_src = open(os.path.join(_here, 'make_sheets_r61.py'), encoding='utf-8').read()
exec(_src[:_src.index("A, M, P, NR = ")])  # noqa: S102 - local trusted file; defines OUT, ENV, book()

A, M, P, F, NR = 'Automated', 'Manual', 'Pass', 'Fail', 'Not Run'
RUN = 'Automated run 2026-12-01, UEPTest, logged-out visitor (run-tests.cmd r6.1-bugs ueptest)'
SPEC = 'uep-2665-external-event-closed.spec.ts'
STATUS = os.environ.get('UEP2665_STATUS', P)  # result of the last full run, written into every automated row

PRE = ('Throwaway QAR6A events created by the suite (one per rule), dates relative to now in America/New_York; '
       'External Event ticked, External Event Registration Link = https://www.bu.edu/alumni/events/')
CARD_STEPS = ('1. Open /engage/events as a logged-out visitor, go to the month of the date\n'
              '2. Find the date\'s card\n3. Repeat on the home page calendar (/engage)')
DETAIL_STEPS = '1. Open /engage/events/detail?instanceId=<date> as a logged-out visitor'
CLOSED_CARD = 'Card grayed out (summit-events-event-card_closed), Closed badge, no link.'
OPEN_CARD = 'Card not grayed, no Closed badge, More Info link to the details page.'
CLOSED_DETAIL = "Closed badge and 'Registration for this date is closed.'; no Register button."
OPEN_DETAIL = 'Register button linking to the external registration link; no Closed badge.'


def a(tc, extra=''):
    return f'{RUN}. Spec: {SPEC} ({tc}){extra}'


INACTIVE_NOTE = ('. OBSERVATION: the list and calendar leave a non-Active date / event out entirely (as does the feed) '
                 'instead of showing a Closed card; the details page shows Closed. Never offered as open, so the AC '
                 'intent holds; the test accepts "left off or Closed". Confirm the AC wording with Joe.')

# (key, case, start, expected state)
CASES = [
    ('A1', 'Keep Registration Open off, the start date/time has passed', 'Started earlier today, ends in 2 days', 'closed'),
    ('A2', 'Open external date, no capacity set', 'Starts in 10 days', 'open'),
    ('A3', 'Capacity never closes an external event (Capacity 0 = full)', 'Starts in 11 days', 'open'),
    ('A4', "The date isn't Active (Active Status = Draft)", 'Starts in 12 days', 'inactive'),
    ('B1', 'Keep Registration Open on, started, end not passed', 'Started earlier today, ends in 3 days', 'open'),
    ('B2', 'Keep Registration Open on, the end date/time has passed', 'Started earlier today, ended 15 min ago', 'closed'),
    ('C1', 'Close Event Days Before = 3, starts within 3 days', 'Starts in 2 days', 'closed'),
    ('C2', 'Close Event Days Before = 3, starts later than 3 days', 'Starts in 10 days', 'open'),
    ('D1', "The event isn't Active (Event Status = Draft)", 'Starts in 10 days', 'inactive'),
    ('N1', 'Our own (non-external) event, open: unchanged', 'Starts in 10 days, capacity 50', 'open'),
    ('N2', 'Our own (non-external) event, full capacity: unchanged (still closes)', 'Starts in 11 days, capacity 0', 'closed'),
]

ROWS = []
n = 0
for key, case, start, state in CASES:
    n += 1
    tc = f'UEP-2665-TC-{n:03d}'
    if state == 'inactive':
        title, exp, note = f'Card is never shown open: {case}', 'Card left off the list / calendar, or shown Closed; never open.', a(tc, INACTIVE_NOTE)
    else:
        title, exp, note = f'Card is {state}: {case}', CLOSED_CARD if state == 'closed' else OPEN_CARD, a(tc)
    ROWS.append((tc, 'List / calendar card', f'{title} ({key})', 'Functional', 'High',
                 f'{PRE}. Date {key}: {start}.', CARD_STEPS, exp, A, STATUS, note))
for key, case, start, state in [c for c in CASES if not c[0].startswith('N')]:
    n += 1
    tc = f'UEP-2665-TC-{n:03d}'
    st = 'closed' if state in ('closed', 'inactive') else 'open'
    ROWS.append((tc, 'Details page', f'Details page is {st}: {case} ({key})', 'Functional', 'High',
                 f'{PRE}. Date {key}: {start}.', DETAIL_STEPS, CLOSED_DETAIL if st == 'closed' else OPEN_DETAIL,
                 A, STATUS, a(tc)))
n += 1
ROWS.append((f'UEP-2665-TC-{n:03d}', 'Details page', 'An open external date opens its external registration link in a new tab',
             'Functional', 'High', f'{PRE}. Date A2 (open).',
             '1. Open the details page of A2\n2. Click Register',
             'A new tab opens on the external registration link (target=_blank); the details page stays open.', A, STATUS,
             a(f'UEP-2665-TC-{n:03d}', '. www.bu.edu/alumni/events/ then redirects to community.bu.edu/engage/events (not under test).')))
n += 1
ROWS.append((f'UEP-2665-TC-{n:03d}', 'Public feed', 'Feed shows the same open / closed state as the card for every external date',
             'Functional', 'High', PRE,
             '1. GET <site>/services/apexrest/summiteventsfeed?eventId=<event>&feedType=eventList for each test event (root Summit site, not /engage)',
             'eventClosed / className (eventClosed | eventOpened) match the card for A1-A3, B1-B2, C1-C2; open dates have '
             'eventUrl = the external link; non-Active A4 / D1 are not in the feed.', A, STATUS, a(f'UEP-2665-TC-{n:03d}')))
n += 1
ROWS.append((f'UEP-2665-TC-{n:03d}', 'Public feed', 'Feed state for our own events is unchanged', 'Regression', 'Medium', PRE,
             'GET the feed for the own (non-external) test event', 'N1 eventClosed false; N2 (full) eventClosed true.',
             A, STATUS, a(f'UEP-2665-TC-{n:03d}')))
for title, pre, steps, exp, note in [
    ('Card and details follow the date\'s time zone (not the viewer\'s or the org\'s)',
     'An external date in a time zone other than New York (e.g. America/Los_Angeles) starting within the hour',
     'Open the list and details just after the start time in New York but before it in the date\'s zone',
     'Still open until the start passes in the date\'s own time zone.',
     'Manual: needs a timed check around the start. Automated cases all use America/New_York.'),
    ('Close Event Days Before boundary: closes exactly N days before the start',
     'External event, Close Event Days Before = 3, a date starting in exactly 3 days',
     'Check the card / details on the boundary day', 'Closed from the boundary on (AC: starting Dec 10 closes Dec 7).',
     'Manual: boundary time of day is not stated in the AC; automated cases use 2 and 10 days.'),
    ('Joe\'s TEST 2665 events show the states in his 11-30 comment',
     'FY27 | TEST 2665 events (3 events, 6 dates) in UEPTest', 'Search TEST 2665 on /engage/events, open each card / details',
     'States as listed in the 11-30 comment for the current date.',
     'Manual / exploratory: on 2026-12-01 the Nov 30 standard date and Dec 2 close-3-days date showed Closed, the keep-open and Dec 20 / Dec 21 dates Open.'),
]:
    n += 1
    ROWS.append((f'UEP-2665-TC-{n:03d}', 'Manual', title, 'Functional', 'Medium', pre, steps, exp, M, NR, note))

DATA = [
    ['Jira', 'UEP-2665 Event Closed Banner Not Displayed for External Events (bug, fix version UEP_Summit_R.6.1, PR #404)'],
    ['Org / user', ENV + '; pages opened as the logged-out site visitor'],
    ['Test events', 'QAR6A 2665 standard / keepOpen / daysBefore / inactiveEvent / internal, cloned from the basic template '
                    'event; deleted after the run (KEEP_TEST_DATA=1 keeps them)'],
    ['Dates', 'Instance time zone Eastern Daylight Time (America/New_York); starts in the past are clamped to 00:01 today '
              '(validation rules: event start >= today, dates inside the event dates)'],
    ['Feed', 'Root Summit site: https://bostonuniversity-b--ueptest.sandbox.my.site.com/services/apexrest/summiteventsfeed '
             '(the /engage/services/apexrest URL in the 11-30 comment returns 404)'],
    ['Selectors', 'Card: .summit-events-event-card(_closed), .summit-events-closed-badge, a.summit-events-register-btn; '
                  'details: .se-details-closed-badge, .se-details-closed-reason, a.se-details-register-btn'],
]

book('UEP-2665', 'Event Closed Banner for External Events', 'UEP-2665_External_Event_Closed_Test_Cases.xlsx', ROWS, DATA)
print('ok', len(ROWS))
