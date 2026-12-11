/**
 * UEP-2853 — Orientation answer fields on Summit Events Registration (UEP-2853_Orientation_Answer_Fields_Test_Cases.xlsx).
 * Field metadata and the layout through the Tooling API; saving values on a throwaway registration through the REST API.
 * Permission-set access is out of scope for this run (user decision 2026-11-17).
 */
import { expect, test } from '@playwright/test';
import { AdvancementApi, PREFIX, newEmail } from './advancement.api';
import { skipUnlessFixtures } from './org';
import { UEP2853, type Uep2853Kind as Kind } from './test-data';

const OBJECT = 'Summit_Events_Registration__c';
const { ending: ENDING, health: HEALTH, contact: CONTACT, adminOnly: ADMIN_ONLY } = UEP2853;

/** The AC table, word for word (test-data.ts). */
const FIELDS = UEP2853.fields;

const DESCRIBE_TYPE: Record<Kind, string> = { picklist: 'picklist', checkbox: 'boolean', text255: 'string', longtext: 'textarea', phone: 'phone' };
const devName = (api: string) => api.replace(/__c$/, '');

let api: AdvancementApi;
test.beforeAll(async () => { api = await AdvancementApi.connect(); });
test.afterAll(async () => {
  await api?.cleanup();
  await api?.dispose();
});

test.describe('UEP-2853 Orientation answer fields @api', () => {
  test('UEP-2853-TC-001 All 20 fields exist with the label, type and length in the AC', async () => {
    const { fields } = await api.sf.describe(OBJECT) as unknown as { fields: { name: string; label: string; type: string; length: number; extraTypeInfo: string | null }[] };
    const byName = new Map(fields.map((f) => [f.name, f]));
    expect(FIELDS).toHaveLength(20);
    for (const spec of FIELDS) {
      const f = byName.get(spec.api);
      expect.soft(f, `${spec.api} exists`).toBeDefined();
      if (!f) continue;
      expect.soft(f.label, `${spec.api} label`).toBe(spec.label);
      expect.soft(f.type, `${spec.api} type`).toBe(DESCRIBE_TYPE[spec.kind]);
      if (spec.kind === 'text255') expect.soft(f.length, `${spec.api} length`).toBe(255);
      if (spec.kind === 'longtext') {
        expect.soft(f.length, `${spec.api} length`).toBe(32768);
        expect.soft(f.extraTypeInfo, `${spec.api} is long (not rich) text`).toBe('plaintextarea');
      }
    }
  });

  test('UEP-2853-TC-002 Help text is word for word as written in the AC', async () => {
    const text = await api.fieldText(OBJECT, FIELDS.map((f) => devName(f.api)));
    for (const spec of FIELDS) {
      expect.soft(text.get(devName(spec.api))?.InlineHelpText, `${spec.api} help text`).toBe(spec.help);
    }
  });

  test('UEP-2853-TC-003 Each description starts with the AC text and ends with the standard Summit Events Question sentence', async () => {
    const text = await api.fieldText(OBJECT, FIELDS.map((f) => devName(f.api)));
    for (const spec of FIELDS) {
      const description = text.get(devName(spec.api))?.Description ?? '';
      expect.soft(description.startsWith(spec.description), `${spec.api} description starts with the AC text\n  got: ${description}`).toBe(true);
      expect.soft(description.trimEnd().endsWith(ENDING), `${spec.api} description ends with the standard sentence\n  got: ${description}`).toBe(true);
    }
  });

  test('UEP-2853-TC-004 Restricted fields say so in the description, then name the access route; others do not', async () => {
    const text = await api.fieldText(OBJECT, FIELDS.map((f) => devName(f.api)));
    for (const spec of FIELDS) {
      const description = text.get(devName(spec.api))?.Description ?? '';
      if (!spec.restricted) {
        expect.soft(description, `${spec.api} is not restricted`).not.toMatch(/Restricted:/);
        continue;
      }
      const marker = spec.restricted === 'health' ? HEALTH : CONTACT;
      const at = description.indexOf(marker);
      expect.soft(at, `${spec.api} says "${marker}"`).toBeGreaterThan(-1);
      expect.soft(description.indexOf(ADMIN_ONLY), `${spec.api} follows it with "${ADMIN_ONLY}"`).toBeGreaterThan(at);
    }
  });

  test('UEP-2853-TC-005 Long text fields hold 32,768 characters and show 3 lines', async () => {
    for (const spec of FIELDS.filter((f) => f.kind === 'longtext')) {
      const meta = await api.fieldMetadata(OBJECT, devName(spec.api)) as { length: number; visibleLines: number };
      expect.soft(meta.length, `${spec.api} length`).toBe(32768);
      expect.soft(meta.visibleLines, `${spec.api} visible lines`).toBe(3);
    }
  });

  test('UEP-2853-TC-006 Dining Needs offers Yes and No only, from the zBU_Yes_No value set', async () => {
    const f = await api.describeField(OBJECT, 'zBU_Dining_Needs__c');
    expect(f.picklistValues.filter((v) => v.active).map((v) => v.value)).toEqual(['Yes', 'No']);
    expect(f.restrictedPicklist, 'restricted').toBe(true);
    const meta = await api.fieldMetadata(OBJECT, 'zBU_Dining_Needs') as { valueSet: { valueSetName: string | null } };
    expect(meta.valueSet.valueSetName).toBe(UEP2853.diningValueSet);
  });

  test('UEP-2853-TC-007 Default layout has an Orientation Information section (two columns) with all 20 fields and Group Number / Group Text at the top', async () => {
    const sections = await api.layoutSections(UEP2853.layout);
    const section = sections.find((s) => s.label === UEP2853.section);
    expect(section, `${UEP2853.section} section`).toBeDefined();
    expect(section!.layoutColumns, 'two columns').toHaveLength(2);
    const columns = section!.layoutColumns.map((c) => (c.layoutItems ?? []).map((i) => i.field).filter(Boolean) as string[]);
    const all = columns.flat();
    for (const spec of FIELDS) expect.soft(all, `${spec.api} on the section`).toContain(spec.api);
    // Reading order is row by row across the two columns.
    const rows = Math.max(...columns.map((c) => c.length));
    const readingOrder = Array.from({ length: rows }, (_, r) => columns.map((c) => c[r])).flat().filter(Boolean);
    expect(readingOrder.slice(0, 2).sort(), 'first row').toEqual([...UEP2853.firstRow].sort());
  });

  test.describe('saving values on a registration', () => {
    skipUnlessFixtures('basicTemplateEventId');
    let registrationId: string;

    test.beforeAll(async () => {
      const event = await api.createEvent('2853 fields');
      const instanceId = await api.createInstance(event.id, `${PREFIX} 2853 fields`, event.date);
      const email = newEmail('f2853');
      api.track(email);
      registrationId = await api.sf.create(OBJECT, {
        Event__c: event.id, Event_Instance__c: instanceId,
        Registrant_First_Name__c: 'QA', Registrant_Last_Name__c: 'AutoTest2853', Registrant_Email__c: email,
      });
    });

    test('UEP-2853-TC-008 Staff can save and read back a value in every field (long text past 255, phone kept as typed)', async () => {
      const long = UEP2853.longText;
      const phone = UEP2853.phone;
      const values: Record<string, unknown> = {};
      for (const spec of FIELDS) {
        values[spec.api] = {
          picklist: 'Yes', checkbox: true, text255: `${spec.label} QA value`, longtext: long, phone,
        }[spec.kind];
      }
      await api.sf.update(OBJECT, registrationId, values);
      const saved = await api.sf.get<Record<string, unknown>>(OBJECT, registrationId, FIELDS.map((f) => f.api));
      for (const spec of FIELDS) expect.soft(saved[spec.api], spec.api).toEqual(values[spec.api]);
      expect(saved.zBU_Emergency_Contact_Phone__c, 'phone stays as typed').toBe(phone);
    });

    test('UEP-2853-TC-009 Dairy Allergy Details stays at 255 characters', async () => {
      expect((await api.tryUpdate(OBJECT, registrationId, { zBU_Dairy_Allergy_Details__c: 'x'.repeat(255) })).error).toBeUndefined();
      const r = await api.tryUpdate(OBJECT, registrationId, { zBU_Dairy_Allergy_Details__c: 'x'.repeat(256) });
      expect(r.error, '256 characters refused').toMatch(/too long|max length|STRING_TOO_LONG/i);
    });

    test('UEP-2853-TC-010 Dining Needs refuses anything other than Yes or No', async () => {
      expect((await api.tryUpdate(OBJECT, registrationId, { zBU_Dining_Needs__c: 'No' })).error).toBeUndefined();
      const r = await api.tryUpdate(OBJECT, registrationId, { zBU_Dining_Needs__c: 'Maybe' });
      expect(r.error, '"Maybe" refused').toMatch(/bad value for restricted picklist/i);
    });
  });
});
