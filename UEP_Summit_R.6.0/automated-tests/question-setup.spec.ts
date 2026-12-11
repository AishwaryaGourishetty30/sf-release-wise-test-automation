/**
 * UEP-1305 / UEP-1308 — custom question setup checks (Summit Events Question records), through the Salesforce API as
 * the automation user of the TEST_ENV org (test-data.ts, org.ts). Automates the setup cases in UEP-1305_Custom_Question_Answer_Mapping_Test_Cases.xlsx and
 * UEP-1308_Show_Require_Rules_Test_Cases.xlsx.
 *
 * Each case tries to save a throwaway question on the R.6.0 QA event and checks the refusal (or acceptance) and its
 * wording. Everything created is deleted afterwards unless KEEP_TEST_DATA=1. Nothing on other events is changed.
 */
import { expect, test } from '@playwright/test';
import { skipUnlessFixtures } from './org';
import { QuestionsApi } from './questions.api';
import { FIELD_TEXT, Q, REGISTRANT_TYPE_LABELS, SETUP, SHOW_AND_REQUIRE_SECTION } from './test-data';

// The Map to Field and show / require save checks need the org's questions fixture event; the metadata checks do not.
const needsQuestionsEvent = () => skipUnlessFixtures('questionsEventId');

let api: QuestionsApi;
test.beforeAll(async () => { api = await QuestionsApi.connect(); });
test.afterAll(async () => {
  await api?.cleanup();
  await api?.dispose();
});

const label = (tc: string) => `QA setup ${tc} ${Date.now()}`;

// ---------------------------------------------------------------------------------------------
// UEP-1305: Map to Field checks
// ---------------------------------------------------------------------------------------------
test.describe('UEP-1305 Map to Field setup checks @api', () => {
  needsQuestionsEvent();

  test('UEP-1305-TC-001 A question without a Map to Field is refused', async () => {
    const r = await api.tryCreateQuestion({ Question_Label__c: label('1305-001'), Question_Field_Type__c: 'Textbox', Map_to_Field__c: null });
    expect(r.id, 'saved').toBeUndefined();
    // Map to Field is also a required field on the object, so the platform may refuse it before the trigger does.
    expect(r.error).toMatch(/Map to Field/);
  });

  test('UEP-1305-TC-002 A Map to Field that is not a registration field is refused, naming the field', async () => {
    const r = await api.tryCreateQuestion({ Question_Label__c: label('1305-002'), Question_Field_Type__c: 'Textbox', Map_to_Field__c: 'zBU_Not_A_Field__c' });
    expect(r.error).toBe(SETUP.notAField('zBU_Not_A_Field__c'));
  });

  test('UEP-1305-TC-003 A formula (calculated) field is refused', async () => {
    const field = await api.calculatedRegistrationField();
    const r = await api.tryCreateQuestion({ Question_Label__c: label('1305-003'), Question_Field_Type__c: 'Textbox', Map_to_Field__c: field });
    expect(r.error).toBe(SETUP.calculated(field));
  });

  test('UEP-1305-TC-004 A field of the wrong type is refused (Checkbox question into a date field)', async () => {
    const r = await api.tryCreateQuestion({ Question_Label__c: label('1305-004'), Question_Field_Type__c: 'Checkbox', Map_to_Field__c: Q.dob.field });
    expect(r.error).toBe(SETUP.wrongType('Checkbox', Q.dob.field, 'date'));
  });

  test('UEP-1305-TC-005 Picklist choices a restricted picklist field does not hold are refused and listed', async () => {
    const r = await api.tryCreateQuestion({
      Question_Label__c: label('1305-005'), Question_Field_Type__c: 'Picklist', Picklist_Values__c: 'Yes\nMaybe', Map_to_Field__c: Q.dining.field,
    });
    expect(r.error).toBe(SETUP.badChoice(Q.dining.field, 'Maybe'));
  });

  test('UEP-1305-TC-006 Editing the choices of a valid picklist question is checked again', async () => {
    const created = await api.tryCreateQuestion({
      Question_Label__c: label('1305-006'), Question_Field_Type__c: 'Picklist', Picklist_Values__c: 'Yes\nNo', Map_to_Field__c: Q.dining.field,
    });
    expect(created.error, 'valid picklist question').toBeUndefined();
    const r = await api.tryUpdateQuestion(created.id!, { Picklist_Values__c: 'Yes\nNo\nSometimes' });
    expect(r.error).toBe(SETUP.badChoice(Q.dining.field, 'Sometimes'));
  });

  test('UEP-1305-TC-007 A picklist question mapped to a text field takes any choices', async () => {
    const r = await api.tryCreateQuestion({
      Question_Label__c: label('1305-007'), Question_Field_Type__c: 'Picklist', Picklist_Values__c: 'XS\nS\nM\nL\nXL\n2XL', Map_to_Field__c: Q.shirt.field,
    });
    expect(r.error).toBeUndefined();
  });

  test('UEP-1305-TC-008 Guests-only questions skip the type check but keep the Map to Field and choice checks', async () => {
    const typeMismatch = await api.tryCreateQuestion({
      Question_Label__c: label('1305-008a'), Registrant_Type__c: 'Guest', Question_Field_Type__c: 'Checkbox', Map_to_Field__c: Q.dob.field,
    });
    expect(typeMismatch.error, 'type mismatch accepted for a guest question').toBeUndefined();

    const badChoice = await api.tryCreateQuestion({
      Question_Label__c: label('1305-008b'), Registrant_Type__c: 'Guest', Question_Field_Type__c: 'Picklist',
      Picklist_Values__c: 'Yes\nMaybe', Map_to_Field__c: Q.dining.field,
    });
    expect(badChoice.error).toBe(SETUP.badChoice(Q.dining.field, 'Maybe'));
  });

  test('UEP-1305-TC-009 "Registrant and guests" questions get every check', async () => {
    const r = await api.tryCreateQuestion({
      Question_Label__c: label('1305-009'), Registrant_Type__c: 'Registrant and Guest', Question_Field_Type__c: 'Checkbox', Map_to_Field__c: Q.dob.field,
    });
    expect(r.error).toBe(SETUP.wrongType('Checkbox', Q.dob.field, 'date'));
  });

  test('UEP-1305-TC-010 Changing only the wording of a saved question saves as before', async () => {
    const created = await api.tryCreateQuestion({ Question_Label__c: label('1305-010'), Question_Field_Type__c: 'Textbox', Map_to_Field__c: Q.emergencyName.field });
    expect(created.error).toBeUndefined();
    const r = await api.tryUpdateQuestion(created.id!, { Question_Label__c: label('1305-010 reworded'), Help_Text__c: 'New help text' });
    expect(r.error).toBeUndefined();
  });
});

test('UEP-1309-TC-001 Registrant Type reads "Registrant only", "Guests only" and "Registrant and guests"; API values unchanged @api', async () => {
  const d = await api.sf.describe('Summit_Events_Question__c') as unknown as {
    fields: { name: string; picklistValues: { value: string; label: string; active: boolean }[] }[];
  };
  const values = d.fields.find((f) => f.name === 'Registrant_Type__c')!.picklistValues.filter((v) => v.active);
  expect(Object.fromEntries(values.map((v) => [v.value, v.label]))).toEqual(REGISTRANT_TYPE_LABELS);
});

// ---------------------------------------------------------------------------------------------
// UEP-1308: show-when and required-when setup rules
// ---------------------------------------------------------------------------------------------
test.describe('UEP-1308 show and require setup rules @api', () => {
  test('UEP-1308-TC-001 A controlling question on another event is refused', async () => {
    needsQuestionsEvent();
    const other = await api.questionOnAnotherEvent();
    const r = await api.tryCreateQuestion({
      Question_Label__c: label('1308-001'), Question_Field_Type__c: 'Textbox', Map_to_Field__c: Q.emergencyName.field,
      Controlling_Question__c: other, Controlling_Logic__c: 'Yes',
    });
    expect(r.error).toBe(SETUP.controllerSameEventEarlier);
  });

  test('UEP-1308-TC-002 A controlling question that does not come earlier in the form is refused', async () => {
    needsQuestionsEvent();
    const tour = await api.questionId(Q.tour.label); // Display Order 55
    const r = await api.tryCreateQuestion({
      Question_Label__c: label('1308-002'), Question_Field_Type__c: 'Textbox', Map_to_Field__c: Q.emergencyName.field,
      Display_Order__c: 20, Controlling_Question__c: tour, Controlling_Logic__c: 'Checked',
    });
    expect(r.error).toBe(SETUP.controllerSameEventEarlier);
  });

  test('UEP-1308-TC-003 Required and Required When Question together are refused', async () => {
    needsQuestionsEvent();
    const tour = await api.questionId(Q.tour.label);
    const r = await api.tryCreateQuestion({
      Question_Label__c: label('1308-003'), Question_Field_Type__c: 'Textbox', Map_to_Field__c: Q.emergencyName.field,
      Required__c: true, zBU_Required_When_Question__c: tour, zBU_Required_When_Answer__c: 'Checked',
    });
    expect(r.error).toBe(SETUP.requiredOrRequiredWhen);
  });

  test('UEP-1308-TC-004 Required When Answer without a Required When Question is refused', async () => {
    needsQuestionsEvent();
    const r = await api.tryCreateQuestion({
      Question_Label__c: label('1308-004'), Question_Field_Type__c: 'Textbox', Map_to_Field__c: Q.emergencyName.field,
      zBU_Required_When_Answer__c: 'Yes',
    });
    expect(r.error).toBe(SETUP.answerNeedsQuestion);
  });

  test('UEP-1308-TC-005 A Required When Question on another event is refused', async () => {
    needsQuestionsEvent();
    const other = await api.questionOnAnotherEvent();
    const r = await api.tryCreateQuestion({
      Question_Label__c: label('1308-005'), Question_Field_Type__c: 'Textbox', Map_to_Field__c: Q.emergencyName.field,
      zBU_Required_When_Question__c: other,
    });
    expect(r.error).toBe(SETUP.requiredWhenSameEvent);
  });

  test('UEP-1308-TC-006 A question cannot be its own Required When Question', async () => {
    needsQuestionsEvent();
    const created = await api.tryCreateQuestion({ Question_Label__c: label('1308-006'), Question_Field_Type__c: 'Textbox', Map_to_Field__c: Q.emergencyName.field });
    expect(created.error).toBeUndefined();
    const r = await api.tryUpdateQuestion(created.id!, { zBU_Required_When_Question__c: created.id });
    // Salesforce refuses a record looking itself up ("Hierarchy Constraint Violation") before the validation rule runs.
    expect(r.id, 'saved').toBeUndefined();
    expect([SETUP.requiredWhenSameEvent, 'Hierarchy Constraint Violation']).toContain(r.error);
  });

  test('UEP-1308-TC-007 Required When Question may come later in the form (Display Order does not matter)', async () => {
    needsQuestionsEvent();
    const tour = await api.questionId(Q.tour.label); // Display Order 55
    const r = await api.tryCreateQuestion({
      Question_Label__c: label('1308-007'), Question_Field_Type__c: 'Textbox', Map_to_Field__c: Q.emergencyName.field,
      Display_Order__c: 5, zBU_Required_When_Question__c: tour, zBU_Required_When_Answer__c: 'Checked',
    });
    expect(r.error).toBeUndefined();
  });

  test('UEP-1308-TC-008 The two new fields have the help text and description from the story, word for word', async () => {
    const text = await api.fieldText(Object.keys(FIELD_TEXT));
    for (const [name, want] of Object.entries(FIELD_TEXT)) {
      expect(text[name]?.help, `${name} help text`).toBe(want.help);
      expect(text[name]?.description, `${name} description`).toBe(want.description);
    }
  });

  test('UEP-1308-TC-009 The Summit Events Question page has a Show and Require Rules section with all four fields', async () => {
    const layout = await api.sf.getRaw('ui-api/layout/Summit_Events_Question__c?mode=Edit') as {
      sections: { heading: string; layoutRows: { layoutItems: { layoutComponents: { apiName?: string }[] }[] }[] }[];
    };
    const section = layout.sections.find((s) => s.heading === SHOW_AND_REQUIRE_SECTION.heading);
    expect(section, 'Show and Require Rules section').toBeTruthy();
    const fields = section!.layoutRows.flatMap((r) => r.layoutItems.flatMap((i) => i.layoutComponents.map((c) => c.apiName)));
    expect(fields.sort()).toEqual([...SHOW_AND_REQUIRE_SECTION.fields].sort());
  });
});
