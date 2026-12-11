# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: ..\UEP_Summit_R.6.1\automated-tests\uep-1236-person-visibility-groups.spec.ts >> UEP-1236 Person Account fields @api >> UEP-1236-TC-008 The Person Account page has an Event Visibility section with both fields, Visibility Integration read-only
- Location: UEP_Summit_R.6.1\automated-tests\uep-1236-person-visibility-groups.spec.ts:104:7

# Error details

```
Error: "Event Visibility" section on Account_Record_Page1

expect(received).toBeDefined()

Received: undefined
```

# Test source

```ts
  7   | import { expect, test } from '@playwright/test';
  8   | import { NOT_A_GROUP, UEP1236, VALUE_SET, VISIBILITY_GROUPS } from './test-data';
  9   | import { VisibilityApi, newPersonEmail } from './visibility.api';
  10  | 
  11  | const { integration: INTEGRATION, manual: MANUAL } = UEP1236;
  12  | const FIELDS = [INTEGRATION, MANUAL];
  13  | const devName = (api: string) => api.replace(/__c$/, '');
  14  | const values = (multi: string | null | undefined) => (multi ? multi.split(';').sort() : []);
  15  | 
  16  | let api: VisibilityApi;
  17  | test.beforeAll(async () => {
  18  |   api = await VisibilityApi.connect();
  19  |   const missing = await api.missingFields(FIELDS);
  20  |   test.skip(missing.length > 0, `UEP-1236 is not deployed in this org (missing ${missing.join(', ')}).`);
  21  | });
  22  | test.afterAll(async () => {
  23  |   await api?.cleanup();
  24  |   await api?.dispose();
  25  | });
  26  | 
  27  | test.describe('UEP-1236 Visibility Groups value set @api', () => {
  28  |   test('UEP-1236-TC-001 The Visibility Groups list exists with the label and description in the AC', async () => {
  29  |     const set = await api.globalValueSet(VALUE_SET.name);
  30  |     expect(set, `global value set ${VALUE_SET.name}`).toBeDefined();
  31  |     expect.soft(set!.label, 'label').toBe(VALUE_SET.label);
  32  |     expect.soft(set!.description, 'description').toBe(VALUE_SET.description);
  33  |   });
  34  | 
  35  |   test('UEP-1236-TC-002 The list has exactly the 25 values in the AC: API name = school code, label = school name, all active', async () => {
  36  |     const set = await api.globalValueSet(VALUE_SET.name);
  37  |     const active = set!.values.filter((v) => v.active);
  38  |     expect.soft(active.map((v) => v.label).sort(), 'labels').toEqual(VISIBILITY_GROUPS.map((g) => g.label).sort());
  39  |     // The describe gives each value its API name next to its label.
  40  |     const f = await api.describeField(INTEGRATION.object, INTEGRATION.api);
  41  |     const got = new Map(f.picklistValues.filter((v) => v.active).map((v) => [v.value, v.label]));
  42  |     expect(got.size, 'value count').toBe(25);
  43  |     for (const g of VISIBILITY_GROUPS) expect.soft(got.get(g.value), `${g.value} label`).toBe(g.label);
  44  |   });
  45  | 
  46  |   test('UEP-1236-TC-003 The 5 legacy schools and the staff-only Additional Program (ADDL) are on the list', async () => {
  47  |     const f = await api.describeField(INTEGRATION.object, INTEGRATION.api);
  48  |     const active = new Set(f.picklistValues.filter((v) => v.active).map((v) => v.value));
  49  |     const kept = VISIBILITY_GROUPS.filter((g) => g.source !== 'Campus Solutions').map((g) => g.value);
  50  |     expect(kept.sort()).toEqual(['ADDL', 'GSM', 'PIA', 'SMG', 'SON', 'UNI']);
  51  |     for (const value of kept) expect.soft(active.has(value), `${value} active`).toBe(true);
  52  |     expect.soft(active.has('UGRD'), 'the account career code UGRD is not a value').toBe(false);
  53  |   });
  54  | });
  55  | 
  56  | test.describe('UEP-1236 Person Account fields @api', () => {
  57  |   test('UEP-1236-TC-004 Visibility Integration and Visibility Manual are multi-selects on the Visibility Groups list (restricted, 4 lines), on Contact and Person Account', async () => {
  58  |     for (const spec of FIELDS) {
  59  |       const f = await api.describeField(spec.object, spec.api);
  60  |       expect.soft(f.label, `${spec.api} label`).toBe(spec.label);
  61  |       expect.soft(f.type, `${spec.api} type`).toBe('multipicklist');
  62  |       expect.soft(f.restrictedPicklist, `${spec.api} restricted`).toBe(true);
  63  |       const meta = await api.fieldMetadata(spec.object, devName(spec.api)) as { visibleLines: number; valueSet: { valueSetName: string | null } };
  64  |       expect.soft(meta.valueSet.valueSetName, `${spec.api} value set`).toBe(VALUE_SET.name);
  65  |       expect.soft(meta.visibleLines, `${spec.api} visible lines`).toBe(4);
  66  |     }
  67  |     for (const pc of UEP1236.personAccountFields) {
  68  |       const f = await api.describeField('Account', pc);
  69  |       expect.soft(f.type, `Account.${pc}`).toBe('multipicklist');
  70  |     }
  71  |   });
  72  | 
  73  |   test('UEP-1236-TC-005 Help text is word for word as written in the AC', async () => {
  74  |     const text = await api.fieldText('Contact', FIELDS.map((f) => devName(f.api)));
  75  |     for (const spec of FIELDS) expect.soft(text.get(devName(spec.api))?.InlineHelpText, `${spec.api} help text`).toBe(spec.help);
  76  |   });
  77  | 
  78  |   test('UEP-1236-TC-006 Descriptions are word for word as written in the AC', async () => {
  79  |     const text = await api.fieldText('Contact', FIELDS.map((f) => devName(f.api)));
  80  |     for (const spec of FIELDS) expect.soft(text.get(devName(spec.api))?.Description, `${spec.api} description`).toBe(spec.description);
  81  |   });
  82  | 
  83  |   test('UEP-1236-TC-007 Only BUEPx edits Visibility Integration; Summit Events Admin reads it and edits Visibility Manual', async () => {
  84  |     const integration = `${INTEGRATION.object}.${INTEGRATION.api}`;
  85  |     const manual = `${MANUAL.object}.${MANUAL.api}`;
  86  |     const grants = await api.fieldGrants([integration, manual]);
  87  |     const grant = (field: string, holder: string) => grants.find((g) => g.field === field && g.holder === holder);
  88  | 
  89  |     const editors = grants.filter((g) => g.field === integration && g.edit).map((g) => g.holder);
  90  |     expect.soft(editors, 'who can edit Visibility Integration').toEqual([UEP1236.integrationWriterPermissionSet]);
  91  | 
  92  |     const admin = UEP1236.adminPermissionSet;
  93  |     expect.soft(grant(integration, admin)?.read, `${admin} reads Visibility Integration`).toBe(true);
  94  |     expect.soft(grant(integration, admin)?.edit, `${admin} cannot edit Visibility Integration`).toBe(false);
  95  |     expect.soft(grant(manual, admin)?.read, `${admin} reads Visibility Manual`).toBe(true);
  96  |     expect.soft(grant(manual, admin)?.edit, `${admin} edits Visibility Manual`).toBe(true);
  97  | 
  98  |     test.info().annotations.push({
  99  |       type: 'Visibility Manual editors',
  100 |       description: grants.filter((g) => g.field === manual && g.edit).map((g) => g.holder).join(', '),
  101 |     });
  102 |   });
  103 | 
  104 |   test('UEP-1236-TC-008 The Person Account page has an Event Visibility section with both fields, Visibility Integration read-only', async () => {
  105 |     const sections = await api.recordPageSections(UEP1236.recordPage);
  106 |     const section = sections.get(UEP1236.section);
> 107 |     expect(section, `"${UEP1236.section}" section on ${UEP1236.recordPage}`).toBeDefined();
      |                                                                              ^ Error: "Event Visibility" section on Account_Record_Page1
  108 |     const [integrationPc, manualPc] = UEP1236.personAccountFields;
  109 |     const byField = new Map(section!.map((f) => [f.field, f.behavior]));
  110 |     expect.soft(byField.has(integrationPc), `${integrationPc} in the section`).toBe(true);
  111 |     expect.soft(byField.has(manualPc), `${manualPc} in the section`).toBe(true);
  112 |     expect.soft(byField.get(integrationPc), `${integrationPc} read-only on the page`).toBe('readonly');
  113 |     expect.soft(byField.get(manualPc), `${manualPc} editable on the page`).not.toBe('readonly');
  114 |   });
  115 | });
  116 | 
  117 | test.describe('UEP-1236 values on a Person Account @api', () => {
  118 |   let personId: string;
  119 |   const [integrationPc, manualPc] = UEP1236.personAccountFields;
  120 | 
  121 |   test.beforeAll(async () => {
  122 |     personId = await api.createPerson(newPersonEmail('p1236'), { FirstName: UEP1236.person.first, LastName: UEP1236.person.last });
  123 |   });
  124 | 
  125 |   test('UEP-1236-TC-009 A person can carry several values across Visibility Integration and Visibility Manual', async () => {
  126 |     const { integration, manual } = UEP1236.sample;
  127 |     await api.sf.update('Account', personId, { [integrationPc]: integration.join(';'), [manualPc]: manual.join(';') });
  128 |     const saved = await api.sf.get<Record<string, string | null>>('Account', personId, [integrationPc, manualPc]);
  129 |     expect.soft(values(saved[integrationPc]), 'Visibility Integration').toEqual([...integration].sort());
  130 |     expect.soft(values(saved[manualPc]), 'Visibility Manual').toEqual([...manual].sort());
  131 |   });
  132 | 
  133 |   test('UEP-1236-TC-010 Changing Visibility Manual leaves Visibility Integration as it was', async () => {
  134 |     await api.sf.update('Account', personId, { [manualPc]: 'BU1' });
  135 |     const saved = await api.sf.get<Record<string, string | null>>('Account', personId, [integrationPc, manualPc]);
  136 |     expect.soft(values(saved[manualPc]), 'Visibility Manual').toEqual(['BU1']);
  137 |     expect.soft(values(saved[integrationPc]), 'Visibility Integration unchanged').toEqual([...UEP1236.sample.integration].sort());
  138 |   });
  139 | 
  140 |   test('UEP-1236-TC-011 A value that is not on the Visibility Groups list is refused', async () => {
  141 |     for (const field of [integrationPc, manualPc]) {
  142 |       const r = await api.tryUpdate('Account', personId, { [field]: NOT_A_GROUP });
  143 |       expect.soft(r.error, `${field} refuses "${NOT_A_GROUP}"`).toMatch(/bad value for restricted picklist/i);
  144 |     }
  145 |   });
  146 | });
  147 | 
```