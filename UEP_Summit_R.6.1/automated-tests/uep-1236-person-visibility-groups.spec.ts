/**
 * UEP-1236 — Visibility Groups on the Person Account (UEP-1236_Visibility_Groups_Person_Account_Test_Cases.xlsx).
 * The Visibility Groups value set and the two Person Account fields through the REST describe and Tooling API; field
 * access through FieldPermissions; the Person Account Lightning page; saving values on a throwaway Person Account.
 * Skips when the org does not have the fields yet.
 */
import { expect, test } from '@playwright/test';
import { NOT_A_GROUP, UEP1236, VALUE_SET, VISIBILITY_GROUPS } from './test-data';
import { VisibilityApi, newPersonEmail } from './visibility.api';

const { integration: INTEGRATION, manual: MANUAL } = UEP1236;
const FIELDS = [INTEGRATION, MANUAL];
const devName = (api: string) => api.replace(/__c$/, '');
const values = (multi: string | null | undefined) => (multi ? multi.split(';').sort() : []);

let api: VisibilityApi;
test.beforeAll(async () => {
  api = await VisibilityApi.connect();
  const missing = await api.missingFields(FIELDS);
  test.skip(missing.length > 0, `UEP-1236 is not deployed in this org (missing ${missing.join(', ')}).`);
});
test.afterAll(async () => {
  await api?.cleanup();
  await api?.dispose();
});

test.describe('UEP-1236 Visibility Groups value set @api', () => {
  test('UEP-1236-TC-001 The Visibility Groups list exists with the label and description in the AC', async () => {
    const set = await api.globalValueSet(VALUE_SET.name);
    expect(set, `global value set ${VALUE_SET.name}`).toBeDefined();
    expect.soft(set!.label, 'label').toBe(VALUE_SET.label);
    expect.soft(set!.description, 'description').toBe(VALUE_SET.description);
  });

  test('UEP-1236-TC-002 The list has exactly the 25 values in the AC: API name = school code, label = school name, all active', async () => {
    const set = await api.globalValueSet(VALUE_SET.name);
    const active = set!.values.filter((v) => v.active);
    expect.soft(active.map((v) => v.label).sort(), 'labels').toEqual(VISIBILITY_GROUPS.map((g) => g.label).sort());
    // The describe gives each value its API name next to its label.
    const f = await api.describeField(INTEGRATION.object, INTEGRATION.api);
    const got = new Map(f.picklistValues.filter((v) => v.active).map((v) => [v.value, v.label]));
    expect(got.size, 'value count').toBe(25);
    for (const g of VISIBILITY_GROUPS) expect.soft(got.get(g.value), `${g.value} label`).toBe(g.label);
  });

  test('UEP-1236-TC-003 The 5 legacy schools and the staff-only Additional Program (ADDL) are on the list', async () => {
    const f = await api.describeField(INTEGRATION.object, INTEGRATION.api);
    const active = new Set(f.picklistValues.filter((v) => v.active).map((v) => v.value));
    const kept = VISIBILITY_GROUPS.filter((g) => g.source !== 'Campus Solutions').map((g) => g.value);
    expect(kept.sort()).toEqual(['ADDL', 'GSM', 'PIA', 'SMG', 'SON', 'UNI']);
    for (const value of kept) expect.soft(active.has(value), `${value} active`).toBe(true);
    expect.soft(active.has('UGRD'), 'the account career code UGRD is not a value').toBe(false);
  });
});

test.describe('UEP-1236 Person Account fields @api', () => {
  test('UEP-1236-TC-004 Visibility Integration and Visibility Manual are multi-selects on the Visibility Groups list (restricted, 4 lines), on Contact and Person Account', async () => {
    for (const spec of FIELDS) {
      const f = await api.describeField(spec.object, spec.api);
      expect.soft(f.label, `${spec.api} label`).toBe(spec.label);
      expect.soft(f.type, `${spec.api} type`).toBe('multipicklist');
      expect.soft(f.restrictedPicklist, `${spec.api} restricted`).toBe(true);
      const meta = await api.fieldMetadata(spec.object, devName(spec.api)) as { visibleLines: number; valueSet: { valueSetName: string | null } };
      expect.soft(meta.valueSet.valueSetName, `${spec.api} value set`).toBe(VALUE_SET.name);
      expect.soft(meta.visibleLines, `${spec.api} visible lines`).toBe(4);
    }
    for (const pc of UEP1236.personAccountFields) {
      const f = await api.describeField('Account', pc);
      expect.soft(f.type, `Account.${pc}`).toBe('multipicklist');
    }
  });

  test('UEP-1236-TC-005 Help text is word for word as written in the AC', async () => {
    const text = await api.fieldText('Contact', FIELDS.map((f) => devName(f.api)));
    for (const spec of FIELDS) expect.soft(text.get(devName(spec.api))?.InlineHelpText, `${spec.api} help text`).toBe(spec.help);
  });

  test('UEP-1236-TC-006 Descriptions are word for word as written in the AC', async () => {
    const text = await api.fieldText('Contact', FIELDS.map((f) => devName(f.api)));
    for (const spec of FIELDS) expect.soft(text.get(devName(spec.api))?.Description, `${spec.api} description`).toBe(spec.description);
  });

  test('UEP-1236-TC-007 Only BUEPx edits Visibility Integration; Summit Events Admin reads it and edits Visibility Manual', async () => {
    const integration = `${INTEGRATION.object}.${INTEGRATION.api}`;
    const manual = `${MANUAL.object}.${MANUAL.api}`;
    const grants = await api.fieldGrants([integration, manual]);
    const grant = (field: string, holder: string) => grants.find((g) => g.field === field && g.holder === holder);

    const editors = grants.filter((g) => g.field === integration && g.edit).map((g) => g.holder);
    expect.soft(editors, 'who can edit Visibility Integration').toEqual([UEP1236.integrationWriterPermissionSet]);

    const admin = UEP1236.adminPermissionSet;
    expect.soft(grant(integration, admin)?.read, `${admin} reads Visibility Integration`).toBe(true);
    expect.soft(grant(integration, admin)?.edit, `${admin} cannot edit Visibility Integration`).toBe(false);
    expect.soft(grant(manual, admin)?.read, `${admin} reads Visibility Manual`).toBe(true);
    expect.soft(grant(manual, admin)?.edit, `${admin} edits Visibility Manual`).toBe(true);

    test.info().annotations.push({
      type: 'Visibility Manual editors',
      description: grants.filter((g) => g.field === manual && g.edit).map((g) => g.holder).join(', '),
    });
  });

  test('UEP-1236-TC-008 The Person Account page has an Event Visibility section with both fields, Visibility Integration read-only', async () => {
    const sections = await api.recordPageSections(UEP1236.recordPage);
    const section = sections.get(UEP1236.section);
    expect(section, `"${UEP1236.section}" section on ${UEP1236.recordPage}`).toBeDefined();
    const [integrationPc, manualPc] = UEP1236.personAccountFields;
    const byField = new Map(section!.map((f) => [f.field, f.behavior]));
    expect.soft(byField.has(integrationPc), `${integrationPc} in the section`).toBe(true);
    expect.soft(byField.has(manualPc), `${manualPc} in the section`).toBe(true);
    expect.soft(byField.get(integrationPc), `${integrationPc} read-only on the page`).toBe('readonly');
    expect.soft(byField.get(manualPc), `${manualPc} editable on the page`).not.toBe('readonly');
  });
});

test.describe('UEP-1236 values on a Person Account @api', () => {
  let personId: string;
  const [integrationPc, manualPc] = UEP1236.personAccountFields;

  test.beforeAll(async () => {
    personId = await api.createPerson(newPersonEmail('p1236'), { FirstName: UEP1236.person.first, LastName: UEP1236.person.last });
  });

  test('UEP-1236-TC-009 A person can carry several values across Visibility Integration and Visibility Manual', async () => {
    const { integration, manual } = UEP1236.sample;
    await api.sf.update('Account', personId, { [integrationPc]: integration.join(';'), [manualPc]: manual.join(';') });
    const saved = await api.sf.get<Record<string, string | null>>('Account', personId, [integrationPc, manualPc]);
    expect.soft(values(saved[integrationPc]), 'Visibility Integration').toEqual([...integration].sort());
    expect.soft(values(saved[manualPc]), 'Visibility Manual').toEqual([...manual].sort());
  });

  test('UEP-1236-TC-010 Changing Visibility Manual leaves Visibility Integration as it was', async () => {
    await api.sf.update('Account', personId, { [manualPc]: 'BU1' });
    const saved = await api.sf.get<Record<string, string | null>>('Account', personId, [integrationPc, manualPc]);
    expect.soft(values(saved[manualPc]), 'Visibility Manual').toEqual(['BU1']);
    expect.soft(values(saved[integrationPc]), 'Visibility Integration unchanged').toEqual([...UEP1236.sample.integration].sort());
  });

  test('UEP-1236-TC-011 A value that is not on the Visibility Groups list is refused', async () => {
    for (const field of [integrationPc, manualPc]) {
      const r = await api.tryUpdate('Account', personId, { [field]: NOT_A_GROUP });
      expect.soft(r.error, `${field} refuses "${NOT_A_GROUP}"`).toMatch(/bad value for restricted picklist/i);
    }
  });
});
