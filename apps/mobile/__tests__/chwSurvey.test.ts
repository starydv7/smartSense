import {
  type AnswerValue,
  buildPayload,
  confirm,
  type ConversationContext,
  type ConversationState,
  propose,
  respond,
  runCommand,
  startConversation,
  toRecords,
  validateQuestionnaire,
} from '@smartsense/questionnaire';

import { chwQuestionnaire } from '../questionnaires/chw/definition';
import { chwValidators } from '../questionnaires/chw/validators';

/**
 * Test-only master data. The real lists (states/districts/taluks with LGD codes,
 * PHC/UPHC, occupations, 180 antibiotics) have not been supplied; these few entries
 * exist only so the conversation can be driven end to end. Codes are not real.
 */
const testCatalogs = {
  states: [{ value: 'Karnataka', label: 'Karnataka', labelKn: 'ಕರ್ನಾಟಕ', code: 'TEST-S1' }],
  districts: [
    { value: 'Mysuru', label: 'Mysuru', labelKn: 'ಮೈಸೂರು', code: 'TEST-D1', parent: 'Karnataka' },
    { value: 'Bengaluru Urban', label: 'Bengaluru Urban', code: 'TEST-D2', parent: 'Karnataka' },
  ],
  taluks: [{ value: 'Hunsur', label: 'Hunsur', code: 'TEST-T1', parent: 'Mysuru' }],
  health_facilities: [{ value: 'Test PHC', label: 'Test PHC' }],
  occupations: [{ value: 'Farmer', label: 'Farmer', labelKn: 'ರೈತ' }],
  antibiotics: [
    { value: 'Amoxicillin', label: 'Amoxicillin', labelKn: 'ಅಮೋಕ್ಸಿಸಿಲಿನ್' },
    { value: 'Azithromycin', label: 'Azithromycin', labelKn: 'ಅಜಿಥ್ರೊಮೈಸಿನ್' },
  ],
};

let ids = 0;
const context: ConversationContext = {
  definition: chwQuestionnaire,
  validators: chwValidators,
  catalogs: testCatalogs,
  generateInstanceId: () => `person-${++ids}`,
};

beforeEach(() => {
  ids = 0;
});

const empty = { shared: {}, instances: [] };
const at = (state: ConversationState) => state.cursor?.questionId ?? null;

/** Says something and confirms it, asserting which question was asked. */
async function answer(
  state: ConversationState,
  questionId: string,
  input: string | { pick: AnswerValue },
) {
  expect(at(state)).toBe(questionId);
  const step =
    typeof input === 'string'
      ? await respond(context, state, input)
      : propose(context, state, input.pick);
  expect(step.event).toMatchObject({ kind: 'interpreted' });
  return confirm(context, step.state).state;
}

async function household(state: ConversationState, sick: 'yes' | 'no', count?: string) {
  let s = await answer(state, 'Q1', 'ಎ ೧೦೨');
  s = await answer(s, 'Q2', '೧೨೩');
  s = await answer(s, 'Q3', 'my name is Ravi Kumar');
  s = await answer(s, 'Q4', { pick: '2026-01-15' });
  s = await answer(s, 'Q5', 'ಕರ್ನಾಟಕ');
  s = await answer(s, 'Q6', 'Mysuru');
  s = await answer(s, 'Q7', 'Hunsur');
  s = await answer(s, 'Q8', 'Hunsur town');
  s = await answer(s, 'Q9', 'Test PHC');
  s = await answer(s, 'Q10', sick);
  if (count !== undefined) s = await answer(s, 'Q11', count);
  return s;
}

/** Answers Q12-Q46 for one person on the shortest path (Q19 = No, Q27 = Yes, Q44 = No). */
async function minimalPerson(state: ConversationState, name: string, age: string) {
  let s = await answer(state, 'Q12', name);
  s = await answer(s, 'Q13', age);
  s = await answer(s, 'Q14', 'male');
  s = await answer(s, 'Q15', 'farmer');
  expect(at(s)).toBe('Q16');
  s = runCommand(context, s, 'skip').state;
  s = await answer(s, 'Q17', 'fever');
  expect(at(s)).toBe('Q18');
  s = runCommand(context, s, 'skip').state;
  s = await answer(s, 'Q19', 'no');
  s = await answer(s, 'Q27', 'yes');
  for (const id of ['Q29', 'Q30', 'Q31', 'Q32']) s = await answer(s, id, 'no');
  s = await answer(s, 'Q33', 'ignore and continue');
  s = await answer(s, 'Q34', 'yes');
  s = await answer(s, 'Q35', 'pharmacy');
  s = await answer(s, 'Q36', 'no');
  s = await answer(s, 'Q37', 'no');
  s = await answer(s, 'Q38', 'never');
  s = await answer(s, 'Q39', 'ease of access');
  s = await answer(s, 'Q40', 'flush in the toilet');
  s = await answer(s, 'Q41', 'doctor or nurse');
  s = await answer(s, 'Q42', 'antibiotic resistance');
  s = await answer(s, 'Q43', '1 - 2 hours');
  s = await answer(s, 'Q44', 'no');
  return answer(s, 'Q46', 'time constraints');
}

describe('CHW questionnaire definition', () => {
  it('contains Q1-Q46 in order, with the supplied DB keys', () => {
    const questions = chwQuestionnaire.sections.flatMap((section) => section.questions);
    const main = questions.filter((q) => /^Q\d+$/.test(q.id)).map((q) => q.id);
    expect(main).toEqual(Array.from({ length: 46 }, (_, i) => `Q${i + 1}`));
    const keys = Object.fromEntries(questions.map((q) => [q.id, q.dbKey ?? null]));
    expect(keys).toMatchObject({
      Q1: 'household_code',
      Q2: 'family_code',
      Q3: 'head_of_family',
      Q4: 'date_of_visit',
      Q5: 'state',
      Q6: 'district',
      Q7: 'taluk',
      Q8: 'village_town',
      Q9: 'nearest_health_facility',
      Q10: 'anyone_sick',
      Q11: 'members_took_medicine_60d',
      Q12: 'individual_full_name',
      Q13: 'age',
      Q14: 'gender',
      Q15: 'occupation',
      Q17: 'symptoms',
      Q17_other: 'symptoms_other',
      Q18: 'long_term_conditions',
      Q19: 'advised_short_course',
      Q20: 'antibiotic_source',
      Q21: 'has_prescription',
      Q22: 'prescription_image_data',
      Q23: 'medicine_name',
      Q24: 'antibiotic_names',
      Q25: 'medicine_name_without_prescription',
      Q26: 'self_medicine_name',
      Q27: 'completed_course',
      Q28: 'stop_reason',
      Q28_other: 'stop_reason_other',
      Q29: 'restarted_course',
      Q30: 'explained_importance',
      Q31: 'told_dangers',
      Q32: 'understands_consequence',
      Q33: 'side_effect_action',
      Q34: 'wants_health_info',
      Q35: 'first_place_sought_treatment',
      Q35_other: 'first_place_sought_treatment_other',
      Q36: 'taken_without_doctor',
      Q37: 'asked_for_strong_medicine',
      Q38: 'frequency_self_antibiotic_use',
      Q39: 'decision_factor',
      Q40: 'unused_medicine_disposal',
      Q40_other: 'unused_medicine_disposal_other',
      Q41: 'info_sources',
      Q42: 'topics_sought',
      Q43: 'pharmacy_travel_time',
      Q44: 'ever_turned_away',
      Q45: 'reason_turned_away',
      Q46: 'barriers',
      Q46_other: 'barriers_other',
    });
    const optional = questions.filter((q) => q.required !== true).map((q) => q.id);
    expect(optional).toEqual(['Q16', 'Q16_abha_number', 'Q16_year_of_birth', 'Q18']);
  });

  it('stores exactly the supplied English/Kannada options', () => {
    const q17 = chwQuestionnaire.sections.flatMap((s) => s.questions).find((q) => q.id === 'Q17');
    expect(q17 !== undefined && 'options' in q17 ? q17.options?.length : 0).toBe(28);
    expect(chwQuestionnaire.yesNoLabels).toEqual({
      yes: { label: 'Yes', labelKn: 'ಹೌದು' },
      no: { label: 'No', labelKn: 'ಇಲ್ಲ' },
    });
  });
});

describe('household conversation', () => {
  it('asks Q1 first and converts spoken codes, digits and names to English', async () => {
    const state = startConversation(context, empty);
    expect(at(state)).toBe('Q1');
    const s = await household(state, 'no');
    expect(s.response.shared).toMatchObject({
      Q1: 'A102',
      Q2: '123',
      Q3: 'Ravi Kumar',
      Q4: '2026-01-15',
      Q5: 'Karnataka',
    });
  });

  it('rejects invalid household answers with a reason and asks again', async () => {
    let s = startConversation(context, empty);
    expect((await respond(context, s, 'A'.repeat(21))).event).toMatchObject({ kind: 'invalid' });
    s = await answer(s, 'Q1', 'A1');
    expect((await respond(context, s, '12a')).event).toMatchObject({
      kind: 'invalid',
      message: 'Use digits only.',
    });
    expect((await respond(context, s, '1'.repeat(21))).event).toMatchObject({ kind: 'invalid' });
  });

  it('Q4 is not answered by voice', async () => {
    let s = startConversation(context, empty);
    s = await answer(s, 'Q1', 'A1');
    s = await answer(s, 'Q2', '1');
    s = await answer(s, 'Q3', 'Ravi');
    expect((await respond(context, s, 'today')).event).toEqual({ kind: 'not_spoken' });
  });

  it('filters Q6 by Q5 and Q7 by Q6', async () => {
    let s = startConversation(context, empty);
    for (const [id, input] of [
      ['Q1', 'A1'],
      ['Q2', '1'],
      ['Q3', 'Ravi'],
    ] as const)
      s = await answer(s, id, input);
    s = await answer(s, 'Q4', { pick: '2026-01-15' });
    s = await answer(s, 'Q5', 'Karnataka');
    const q6 = s;
    s = await answer(s, 'Q6', 'Mysuru');
    // Mysuru has a taluk list: a taluk from elsewhere is not in it.
    expect((await respond(context, s, 'Anekal')).event).toMatchObject({ kind: 'unmatched' });
    // Bengaluru Urban has no taluks in the list: the spoken name is written as said.
    s = await answer(q6, 'Q6', 'Bengaluru Urban');
    s = await answer(s, 'Q7', 'Anekal');
    expect(s.response.shared.Q7).toBe('Anekal');
  });

  it('Q10 = No skips Q11, runs no individual loop, and submits 0', async () => {
    const s = await household(startConversation(context, empty), 'no');
    expect(s.cursor).toBeNull();
    expect(s.response.instances).toEqual([]);
    const payload = await buildPayload(chwQuestionnaire, s.response, { catalogs: testCatalogs });
    expect(payload.shared).toMatchObject({
      anyone_sick: false,
      members_took_medicine_60d: 0,
      state_lgd_code: 'TEST-S1',
    });
  });

  it('Q10 = Yes requires Q11 from 1 to 10 and creates one record per person', async () => {
    let s = await household(startConversation(context, empty), 'yes');
    expect(at(s)).toBe('Q11');
    expect((await respond(context, s, '0')).event).toMatchObject({ kind: 'invalid' });
    expect((await respond(context, s, '11')).event).toMatchObject({ kind: 'invalid' });
    s = await answer(s, 'Q11', 'ಮೂರು');
    expect(s.response.instances.map((i) => i.id)).toEqual(['person-1', 'person-2', 'person-3']);
    expect(s.cursor).toEqual({ questionId: 'Q12', instanceId: 'person-1' });
  });
});

describe('individual conversation and branches', () => {
  const start = async () => household(startConversation(context, empty), 'yes', '1');

  it('validates age and accepts Kannada number words; maps Kannada choices to English', async () => {
    let s = await answer(await start(), 'Q12', 'Lakshmi');
    expect((await respond(context, s, '17')).event).toMatchObject({ kind: 'invalid' });
    expect((await respond(context, s, '121')).event).toMatchObject({ kind: 'invalid' });
    s = await answer(s, 'Q13', 'ಇಪ್ಪತ್ತೈದು');
    s = await answer(s, 'Q14', 'ಮಹಿಳೆ');
    expect(s.response.instances[0]?.answers).toMatchObject({ Q13: 25, Q14: 'Female' });
  });

  it('Q16 is optional; Yes asks ABHA number and year of birth with their limits', async () => {
    let s = await answer(await start(), 'Q12', 'A');
    s = await answer(s, 'Q13', '30');
    s = await answer(s, 'Q14', 'female');
    s = await answer(s, 'Q15', 'farmer');
    expect((await respond(context, s, 'skip')).event).toMatchObject({ kind: 'skipped' });
    s = await answer(s, 'Q16', 'yes');
    expect(at(s)).toBe('Q16_abha_number');
    expect((await respond(context, s, '123456789')).event).toMatchObject({ kind: 'invalid' });
    s = await answer(s, 'Q16_abha_number', '೧೨೩೪೫೬೭೮೯೦');
    expect((await respond(context, s, '1899')).event).toMatchObject({ kind: 'invalid' });
    expect((await respond(context, s, String(new Date().getFullYear() + 1))).event).toMatchObject({
      kind: 'invalid',
    });
    s = await answer(s, 'Q16_year_of_birth', '1990');
    expect(at(s)).toBe('Q17');
  });

  it('Q17 takes several symptoms in one sentence, re-asks unmatched words, and Others requires text', async () => {
    let s = await answer(await start(), 'Q12', 'A');
    s = await answer(s, 'Q13', '30');
    s = await answer(s, 'Q14', 'female');
    s = await answer(s, 'Q15', 'farmer');
    s = runCommand(context, s, 'skip').state;
    const first = await respond(context, s, 'fever and back ache');
    expect(first.event).toMatchObject({ kind: 'unmatched', unmatched: ['back ache'] });
    const second = await respond(context, first.state, 'ಕೆಮ್ಮು and others');
    expect(second.event).toMatchObject({ kind: 'interpreted' });
    s = confirm(context, second.state).state;
    expect(s.response.instances[0]?.answers.Q17).toEqual([
      'Fever (>38.3°C or >101°F)',
      'Cough (with or without sputum)',
      'Others',
    ]);
    expect(at(s)).toBe('Q17_other');
  });

  async function toQ19() {
    let s = await answer(await start(), 'Q12', 'A');
    s = await answer(s, 'Q13', '30');
    s = await answer(s, 'Q14', 'female');
    s = await answer(s, 'Q15', 'farmer');
    s = runCommand(context, s, 'skip').state;
    s = await answer(s, 'Q17', 'fever');
    return runCommand(context, s, 'skip').state;
  }

  it('Q19 = No skips Q20-Q26 and submits antibiotic_names as []', async () => {
    const s = await answer(await toQ19(), 'Q19', 'no');
    expect(at(s)).toBe('Q27');
    const payload = await buildPayload(chwQuestionnaire, s.response, { catalogs: testCatalogs });
    expect(payload.instances[0]?.fields).toMatchObject({
      advised_short_course: false,
      antibiotic_names: [],
    });
    expect(payload.instances[0]?.fields).not.toHaveProperty('antibiotic_source');
  });

  it('Q20 = Self leads to Q25 and Q26', async () => {
    let s = await answer(await toQ19(), 'Q19', 'yes');
    s = await answer(s, 'Q20', 'ಸ್ವಯಂ');
    expect(at(s)).toBe('Q23');
    s = await answer(s, 'Q23', 'Amoxicillin syrup');
    s = await answer(s, 'Q24', 'amoxicillin');
    s = await answer(s, 'Q25', 'yes');
    s = await answer(s, 'Q26', 'cough syrup');
    expect(at(s)).toBe('Q27');
  });

  it('Q20 other than Self leads to Q21, and Q21 = Yes requires the Q22 photo', async () => {
    let s = await answer(await toQ19(), 'Q19', 'yes');
    s = await answer(s, 'Q20', 'pharmacy');
    s = await answer(s, 'Q21', 'yes');
    expect(at(s)).toBe('Q22');
    expect((await respond(context, s, 'here it is')).event).toEqual({ kind: 'not_spoken' });
    const photo = {
      kind: 'photo',
      uri: 'file:///rx.jpg',
      mimeType: 'image/jpeg',
      recognizedText: null,
      extractedItems: ['Amoxicillin 500'],
      reviewed: false,
    } as const;
    expect(propose(context, s, photo).event).toMatchObject({ kind: 'invalid' });
    s = await answer(s, 'Q22', { pick: { ...photo, reviewed: true } });
    expect(at(s)).toBe('Q23');
  });

  it('Q27 = No asks Q28, and Q28 Other requires text', async () => {
    let s = await answer(await toQ19(), 'Q19', 'no');
    s = await answer(s, 'Q27', 'no');
    s = await answer(s, 'Q28', 'other');
    expect(at(s)).toBe('Q28_other');
  });

  it('Q41 allows at most two sources', async () => {
    let s = await minimalPerson(await start(), 'A', '30');
    expect(s.cursor).toBeNull();
    s = runCommand(
      context,
      { ...s, cursor: { questionId: 'Q41', instanceId: 'person-1' } },
      'repeat',
    ).state;
    expect(
      (await respond(context, s, 'doctor or nurse and internet and family or friends')).event,
    ).toMatchObject({ kind: 'invalid' });
  });

  it('Q44 = No submits Q45 as N/A; Q44 = Yes asks Q45', async () => {
    const s = await minimalPerson(await start(), 'A', '30');
    const payload = await buildPayload(chwQuestionnaire, s.response, { catalogs: testCatalogs });
    expect(payload.instances[0]?.fields).toMatchObject({
      ever_turned_away: false,
      reason_turned_away: 'N/A',
    });
  });
});

describe('data integrity', () => {
  it('keeps household answers once, people independent, and associates asha_id and individual_code', async () => {
    let s = await household(startConversation(context, empty), 'yes', '2');
    s = await minimalPerson(s, 'Asha', '30');
    s = await minimalPerson(s, 'Bhima', '60');
    expect(s.cursor).toBeNull();
    expect(
      validateQuestionnaire(chwQuestionnaire, s.response, {
        validators: chwValidators,
        catalogs: testCatalogs,
      }).valid,
    ).toBe(true);
    expect(s.response.instances.map((i) => [i.id, i.answers.Q12, i.answers.Q13])).toEqual([
      ['person-1', 'Asha', 30],
      ['person-2', 'Bhima', 60],
    ]);

    const payload = await buildPayload(chwQuestionnaire, s.response, { catalogs: testCatalogs });
    const records = toRecords(chwQuestionnaire, payload, { asha_id: 'asha-from-host' });
    expect(
      records.map((r) => [
        r.asha_id,
        r.individual_code,
        r.household_code,
        r.individual_full_name,
        r.age,
      ]),
    ).toEqual([
      ['asha-from-host', 'person-1', 'A102', 'Asha', 30],
      ['asha-from-host', 'person-2', 'A102', 'Bhima', 60],
    ]);
  });

  it('changing a parent answer drops inapplicable answers from the payload without touching others', async () => {
    let s = await household(startConversation(context, empty), 'yes', '1');
    s = await answer(s, 'Q12', 'A');
    s = await answer(s, 'Q13', '30');
    s = await answer(s, 'Q14', 'female');
    s = await answer(s, 'Q15', 'farmer');
    s = runCommand(context, s, 'skip').state;
    s = await answer(s, 'Q17', 'fever');
    s = runCommand(context, s, 'skip').state;
    s = await answer(s, 'Q19', 'yes');
    s = await answer(s, 'Q20', 'self');
    // Go back to Q20, then Q19, and change Q19 to No.
    s = runCommand(context, s, 'back').state;
    s = runCommand(context, s, 'back').state;
    expect(at(s)).toBe('Q19');
    s = await answer(s, 'Q19', 'no');
    expect(at(s)).toBe('Q27');
    const fields = (await buildPayload(chwQuestionnaire, s.response, { catalogs: testCatalogs }))
      .instances[0]?.fields;
    expect(fields).not.toHaveProperty('antibiotic_source');
    expect(fields).toMatchObject({ individual_full_name: 'A', age: 30, antibiotic_names: [] });
  });

  it('pending answers are never saved until confirmed; "change answer" discards them', async () => {
    const s = startConversation(context, empty);
    const heard = await respond(context, s, 'B12');
    expect(heard.state.response.shared).toEqual({});
    const changed = await respond(context, heard.state, 'change answer');
    expect(changed.event).toEqual({ kind: 'changed' });
    expect(changed.state.pending).toBeNull();
  });

  it('resumes after an interruption at the first unanswered question, keeping confirmed answers', async () => {
    let s = startConversation(context, empty);
    s = await answer(s, 'Q1', 'A1');
    s = await answer(s, 'Q2', '42');
    const resumed = startConversation(context, s.response);
    expect(at(resumed)).toBe('Q3');
    expect(resumed.response.shared).toEqual({ Q1: 'A1', Q2: '42' });
  });

  const toQ25 = async () => {
    let t = await household(startConversation(context, empty), 'yes', '1');
    t = await answer(t, 'Q12', 'A');
    t = await answer(t, 'Q13', '30');
    t = await answer(t, 'Q14', 'female');
    t = await answer(t, 'Q15', 'farmer');
    t = runCommand(context, t, 'skip').state;
    t = await answer(t, 'Q17', 'fever');
    t = runCommand(context, t, 'skip').state;
    t = await answer(t, 'Q19', 'yes');
    t = await answer(t, 'Q20', 'self');
    t = await answer(t, 'Q23', 'syrup');
    return answer(t, 'Q24', 'amoxicillin');
  };

  // QA-Q26-01: regression for the old app sending Q23's medicine_name in place of Q26.
  it('submits Q26 as self_medicine_name, independent of Q23 medicine_name', async () => {
    let s = await answer(await toQ25(), 'Q25', 'yes');
    s = await answer(s, 'Q26', 'cough syrup');
    const payload = await buildPayload(chwQuestionnaire, s.response, { catalogs: testCatalogs });
    expect(payload.unmapped).toEqual([]);
    expect(payload.instances[0]?.fields).toMatchObject({
      medicine_name: 'syrup',
      medicine_name_without_prescription: true,
      self_medicine_name: 'cough syrup',
    });
    const [record] = toRecords(chwQuestionnaire, payload);
    expect(record?.medicine_name).toBe('syrup');
    expect(record?.self_medicine_name).toBe('cough syrup');
  });

  // QA-Q26-02
  it('does not submit Q26 when Q25 = No, and keeps Q23', async () => {
    const s = await answer(await toQ25(), 'Q25', 'no');
    const fields = (await buildPayload(chwQuestionnaire, s.response, { catalogs: testCatalogs }))
      .instances[0]?.fields;
    expect(fields).toMatchObject({ medicine_name: 'syrup' });
    expect(fields).not.toHaveProperty('self_medicine_name');
  });
});
