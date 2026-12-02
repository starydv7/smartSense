import {
  type AnswerUnderstanding,
  type AnswerValue,
  buildPayload,
  buildSubmission,
  closeSelector,
  confirm,
  type ConversationContext,
  type ConversationState,
  goTo,
  interpretAnswer,
  openSelector,
  propose,
  recordCaptureFailure,
  removePerson,
  respond,
  restoreConversation,
  runCommand,
  saveConversation,
  startConversation,
  surplusInstances,
  validateQuestionnaire,
} from '@smartsense/questionnaire';

import { checkSurveyRowsContract } from '../questionnaires/chw/contract';
import { chwQuestionnaire } from '../questionnaires/chw/definition';
import { chwValidators } from '../questionnaires/chw/validators';
import { checkPrescriptionImage, MAX_PRESCRIPTION_IMAGE_BYTES } from '../services/photos';
import { classifyRecognizerError } from '../services/speech';

/** Test-only master data (codes are not real); the real lists have not been supplied. */
const testCatalogs = {
  states: [{ value: 'Karnataka', label: 'Karnataka', labelKn: 'ಕರ್ನಾಟಕ', code: 'TEST-S1' }],
  districts: [{ value: 'Mysuru', label: 'Mysuru', code: 'TEST-D1', parent: 'Karnataka' }],
  taluks: [{ value: 'Hunsur', label: 'Hunsur', code: 'TEST-T1', parent: 'Mysuru' }],
  health_facilities: [{ value: 'Test PHC', label: 'Test PHC' }],
  occupations: [{ value: 'Farmer', label: 'Farmer', labelKn: 'ರೈತ' }],
  antibiotics: [{ value: 'Amoxicillin', label: 'Amoxicillin' }],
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
const person = (state: ConversationState, index = 0) =>
  state.response.instances[index]?.answers ?? {};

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

async function household(sick: 'yes' | 'no', count?: string) {
  let s = startConversation(context, empty);
  s = await answer(s, 'Q1', 'A1');
  s = await answer(s, 'Q2', '1');
  s = await answer(s, 'Q3', 'Ravi');
  s = await answer(s, 'Q4', { pick: '2026-01-15' });
  s = await answer(s, 'Q5', 'Karnataka');
  s = await answer(s, 'Q6', 'Mysuru');
  s = await answer(s, 'Q7', 'Hunsur');
  s = await answer(s, 'Q8', 'Hunsur');
  s = await answer(s, 'Q9', 'Test PHC');
  s = await answer(s, 'Q10', sick);
  if (count !== undefined) s = await answer(s, 'Q11', count);
  return s;
}

/** Person 1 up to Q17 (Q16 skipped). */
async function toQ17() {
  let s = await household('yes', '1');
  s = await answer(s, 'Q12', 'Lakshmi');
  s = await answer(s, 'Q13', '30');
  s = await answer(s, 'Q14', 'female');
  s = await answer(s, 'Q15', 'farmer');
  return runCommand(context, s, 'skip').state;
}

async function toQ19() {
  const s = await answer(await toQ17(), 'Q17', 'fever');
  return runCommand(context, s, 'skip').state;
}

/** Person 1 from Q27 to Q46 on the shortest path. */
async function finishPerson(state: ConversationState) {
  let s = await answer(state, 'Q27', 'yes');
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

const valid = (state: ConversationState) =>
  validateQuestionnaire(chwQuestionnaire, state.response, {
    validators: chwValidators,
    catalogs: testCatalogs,
  }).valid;

describe('automatic dropdown fallback', () => {
  // QA-FB-01
  it('opens the full approved list when a single-choice answer matches nothing, keeping the transcript', async () => {
    let s = await answer(await toQ19(), 'Q19', 'no');
    s = await answer(s, 'Q27', 'no');
    expect(at(s)).toBe('Q28');
    const step = await respond(context, s, 'mujhe yaad nahi');
    expect(step.event).toMatchObject({ kind: 'unmatched', action: 'open_selector' });
    expect(step.state.fallback).toMatchObject({
      mode: 'selector',
      reason: 'no_match',
      transcript: 'mujhe yaad nahi',
    });
    // Nothing was guessed: no pending answer and nothing saved.
    expect(step.state.pending).toBeNull();
    expect(person(step.state).Q28).toBeUndefined();
    // Picking from the list is validated and read back; the list stays open until confirmed.
    const picked = propose(context, step.state, 'Side Effects');
    expect(picked.event).toEqual({
      kind: 'interpreted',
      display: 'Side Effects / ದುಷ್ಪರಿಣಾಮಗಳು',
    });
    expect(picked.state.fallback).not.toBeNull();
    const saved = confirm(context, picked.state).state;
    expect(person(saved).Q28).toBe('Side Effects');
    expect(saved.fallback).toBeNull();
  });

  // QA-FB-02
  it('never maps an unmatched answer to Others or Other', async () => {
    let s = await answer(await toQ19(), 'Q19', 'no');
    s = await answer(s, 'Q27', 'no');
    const step = await respond(context, s, 'something else entirely');
    expect(step.event.kind).toBe('unmatched');
    expect(step.state.pending).toBeNull();
    // Saying "other" explicitly is a real match.
    expect((await respond(context, s, 'other')).event).toMatchObject({ kind: 'interpreted' });
  });

  // QA-FB-03
  it('Yes/No: an unmatched answer opens the two choices', async () => {
    const s = await toQ19();
    const step = await respond(context, s, 'maybe');
    expect(step.event).toMatchObject({ kind: 'unmatched', action: 'open_selector' });
    expect(step.state.fallback?.mode).toBe('selector');
  });

  // QA-FB-04
  it('a parameter rejected from the list reopens the same list (confirmation rejected)', async () => {
    let s = await answer(await toQ19(), 'Q19', 'no');
    s = await answer(s, 'Q27', 'no');
    s = (await respond(context, s, 'unknown')).state;
    s = propose(context, s, 'Felt better').state;
    const rejected = runCommand(context, s, 'change');
    expect(rejected.event).toEqual({ kind: 'changed' });
    expect(rejected.state.pending).toBeNull();
    expect(rejected.state.fallback?.mode).toBe('selector');
  });

  // QA-FB-05
  it('closing the list leaves the question unanswered; it can be reopened on request', async () => {
    let s = await answer(await toQ19(), 'Q19', 'no');
    s = await answer(s, 'Q27', 'no');
    s = (await respond(context, s, 'unknown')).state;
    const closed = closeSelector(s);
    expect(closed.event).toEqual({ kind: 'selector_closed' });
    expect(closed.state.fallback).toBeNull();
    expect(at(closed.state)).toBe('Q28');
    expect(person(closed.state).Q28).toBeUndefined();
    const reopened = openSelector(context, closed.state);
    expect(reopened.state.fallback).toMatchObject({ mode: 'selector', reason: 'requested' });
  });

  // QA-FB-07
  it('an answer naming two single-choice options is ambiguous: candidates shown, list opened, nothing chosen', async () => {
    let s = await finishPerson(await answer(await toQ19(), 'Q19', 'no'));
    s = goTo(s, { questionId: 'Q35', instanceId: 'person-1' });
    const step = await respond(context, s, 'private clinic or private hospital');
    expect(step.event).toEqual({
      kind: 'ambiguous',
      candidates: ['Private clinic / ಖಾಸಗಿ ಕ್ಲಿನಿಕ್', 'Private hospital / ಖಾಸಗಿ ಆಸ್ಪತ್ರೆ'],
      action: 'open_selector',
    });
    expect(step.state.fallback).toMatchObject({
      mode: 'selector',
      reason: 'ambiguous',
      candidates: ['Private clinic', 'Private hospital'],
    });
    expect(step.state.pending).toBeNull();
  });

  // QA-FB-06
  it('an AI suggestion that is not an approved option is rejected by validation', async () => {
    const inventing: AnswerUnderstanding = {
      understand: async (request) => ({
        ...interpretAnswer(request),
        status: 'understood',
        value: 'Burning stomach',
        matched: ['Burning stomach'],
        unmatched: [],
        confidence: 'medium',
        needsClarification: false,
      }),
    };
    let s = await answer(await toQ19(), 'Q19', 'no');
    s = await answer(s, 'Q27', 'no');
    const step = await respond(context, s, 'pet mein jalan', inventing);
    expect(step.event).toMatchObject({ kind: 'invalid', action: 'open_selector' });
    expect(step.state.pending).toBeNull();
    expect(step.state.fallback?.mode).toBe('selector');
  });
});

describe('multi-select partial matching (Q17)', () => {
  // QA-MS-01
  it('keeps matched symptoms, asks only about the unmatched phrase, and opens the full list', async () => {
    const s = await toQ17();
    const step = await respond(context, s, 'fever, cough and pet mein jalan');
    expect(step.event).toMatchObject({
      kind: 'unmatched',
      unmatched: ['pet mein jalan'],
      matched: ['Fever (>38.3°C or >101°F) / ಜ್ವರ', 'Cough (with or without sputum) / ಕೆಮ್ಮು'],
      action: 'open_selector',
    });
    expect(step.state.partial).toEqual([
      'Fever (>38.3°C or >101°F)',
      'Cough (with or without sputum)',
    ]);
    // "Burning sensation" is not classified as abdominal pain.
    expect(step.state.partial).not.toContain('Abdominal pain');
    expect(person(step.state).Q17).toBeUndefined();

    // The ASHA picks the third symptom from the full list; matched ones are kept.
    const picked = propose(context, step.state, [...(step.state.partial ?? []), 'Abdominal pain']);
    expect(picked.event.kind).toBe('interpreted');
    const saved = confirm(context, picked.state).state;
    expect(person(saved).Q17).toEqual([
      'Fever (>38.3°C or >101°F)',
      'Cough (with or without sputum)',
      'Abdominal pain',
    ]);
  });

  // QA-MS-02
  it('combines a clarification with the symptoms already matched and deduplicates', async () => {
    const s = await toQ17();
    const first = await respond(context, s, 'fever and pet mein jalan');
    const second = await respond(context, first.state, 'fever and headache');
    expect(second.event.kind).toBe('interpreted');
    expect(second.state.pending?.value).toEqual(['Fever (>38.3°C or >101°F)', 'Headache']);
  });

  // QA-MS-03
  it('accepts mixed Kannada and English in one sentence', async () => {
    const step = await respond(context, await toQ17(), 'ಜ್ವರ and headache ಮತ್ತು ಕೆಮ್ಮು');
    expect(step.state.pending?.value).toEqual([
      'Fever (>38.3°C or >101°F)',
      'Headache',
      'Cough (with or without sputum)',
    ]);
  });

  // QA-MS-04
  it('Q41 enforces the maximum of two and opens the list', async () => {
    let s = await finishPerson(await answer(await toQ19(), 'Q19', 'no'));
    s = goTo(s, { questionId: 'Q41', instanceId: 'person-1' });
    const step = await respond(context, s, 'doctor or nurse and internet and family or friends');
    expect(step.event).toMatchObject({
      kind: 'invalid',
      message: 'Choose no more than 2 options.',
      action: 'open_selector',
    });
  });
});

describe('failure classification and recovery', () => {
  const q1 = () => startConversation(context, empty);

  // QA-REC-01
  it('two consecutive no-speech failures offer manual input; voice can still be retried', () => {
    const first = recordCaptureFailure(context, q1(), 'no_speech');
    expect(first.event).toMatchObject({ kind: 'capture_failed', action: 'retry_voice' });
    expect(first.state.fallback).toBeNull();
    const second = recordCaptureFailure(context, first.state, 'no_speech');
    expect(second.event).toMatchObject({ kind: 'capture_failed', action: 'manual_input' });
    expect(second.state.fallback).toMatchObject({ mode: 'manual', reason: 'no_speech' });
    // A later successful utterance still works and ends the failure run.
    return respond(context, second.state, 'A1').then((step) => {
      expect(step.event.kind).toBe('interpreted');
      expect(step.state.attempts.capture).toBe(0);
    });
  });

  // QA-REC-02
  it('microphone permission denied offers manual input at once', () => {
    const step = recordCaptureFailure(context, q1(), 'permission_denied');
    expect(step.event).toMatchObject({ action: 'manual_input' });
    expect(step.event).toMatchObject({ message: expect.stringContaining('Microphone permission') });
  });

  // QA-REC-03
  it('Kannada recognition unsupported suggests switching language', () => {
    expect(recordCaptureFailure(context, q1(), 'language_unsupported').event).toMatchObject({
      action: 'switch_language',
    });
  });

  // QA-REC-04
  it('network and STT failures are retried by voice, then manual', () => {
    const a = recordCaptureFailure(context, q1(), 'network');
    expect(a.event).toMatchObject({ action: 'retry_voice' });
    expect(recordCaptureFailure(context, a.state, 'stt_failure').event).toMatchObject({
      action: 'manual_input',
    });
  });

  // QA-REC-05
  it('capture failures on a choice question open the full list', async () => {
    const s = await toQ19();
    const a = recordCaptureFailure(context, s, 'empty_transcript');
    const b = recordCaptureFailure(context, a.state, 'empty_transcript');
    expect(b.event).toMatchObject({ action: 'open_selector' });
    expect(b.state.fallback?.mode).toBe('selector');
  });

  // QA-REC-06
  it('retry limits are configurable', () => {
    const strict = { ...context, retryPolicy: { maxCaptureFailures: 1 } };
    expect(
      recordCaptureFailure(strict, startConversation(strict, empty), 'no_speech').event,
    ).toMatchObject({ action: 'manual_input' });
  });

  // QA-REC-07
  it('invalid numbers show the exact rule; manual input after three violations', async () => {
    let s = await household('yes', '1');
    s = await answer(s, 'Q12', 'A');
    const one = await respond(context, s, '17');
    expect(one.event).toMatchObject({
      kind: 'invalid',
      message: 'Enter a value of at least 18.',
      action: 'retry_voice',
    });
    const two = await respond(context, one.state, '121');
    expect(two.event).toMatchObject({ message: 'Enter a value of no more than 120.' });
    const three = await respond(context, two.state, '150');
    expect(three.event).toMatchObject({ action: 'manual_input' });
    expect(three.state.fallback).toMatchObject({ mode: 'manual', transcript: '150' });
  });

  // QA-REC-08
  it('invalid ID: letters in the Family ID are rejected with the rule', async () => {
    let s = startConversation(context, empty);
    s = await answer(s, 'Q1', 'A1');
    expect((await respond(context, s, '12a')).event).toMatchObject({
      kind: 'invalid',
      message: 'Use digits only.',
    });
  });

  // QA-REC-09
  it('an unavailable AI provider falls back to the rules', async () => {
    const down: AnswerUnderstanding = {
      understand: async () => {
        throw new Error('offline');
      },
    };
    const step = await respond(context, startConversation(context, empty), 'ಎ ೧೨', down);
    expect(step.event).toMatchObject({ kind: 'interpreted', display: 'A12' });
  });

  // QA-REC-10
  it('a transcript the AI could not understand is reprocessed by the rules before asking again', async () => {
    const unsure: AnswerUnderstanding = {
      understand: async (request) => ({
        questionId: request.question.id,
        raw: request.utterance,
        status: 'unclear',
        matched: [],
        unmatched: [],
        candidates: [],
        confidence: 'none',
        needsClarification: true,
      }),
    };
    const s = await toQ19();
    const step = await respond(context, s, 'ಹೌದು', unsure);
    expect(step.event).toMatchObject({ kind: 'interpreted', display: 'Yes / ಹೌದು' });
  });

  // QA-REC-12
  it('required questions cannot be skipped or answered with blank text', async () => {
    const s = startConversation(context, empty);
    expect(runCommand(context, s, 'skip').event).toEqual({
      kind: 'invalid',
      message: 'This question is required, so it cannot be skipped.',
    });
    expect((await respond(context, s, '   ')).event).toMatchObject({ kind: 'invalid' });
    expect(at(s)).toBe('Q1');
  });

  // QA-REC-11
  it('maps recognizer error codes to failure kinds', () => {
    expect(classifyRecognizerError('not-allowed')).toBe('permission_denied');
    expect(classifyRecognizerError('network')).toBe('network');
    expect(classifyRecognizerError('language-not-supported')).toBe('language_unsupported');
    expect(classifyRecognizerError('no-speech')).toBeNull();
    expect(classifyRecognizerError('nomatch')).toBe('empty_transcript');
    expect(classifyRecognizerError('something-new')).toBe('stt_failure');
  });
});

describe('restoring a conversation (app restart)', () => {
  // QA-PERSIST-02
  it('restores the same question, history, partial matches and open list', async () => {
    const s = await toQ17();
    const step = await respond(context, s, 'fever and pet mein jalan');
    const saved = JSON.parse(JSON.stringify(saveConversation(step.state))) as unknown;
    const restored = restoreConversation(context, step.state.response, saved);
    expect(restored.cursor).toEqual(step.state.cursor);
    expect(restored.partial).toEqual(['Fever (>38.3°C or >101°F)']);
    expect(restored.fallback).toMatchObject({ mode: 'selector', unmatched: ['pet mein jalan'] });
    expect(restored.history).toEqual(step.state.history);
    expect(restored.pending).toBeNull();
  });

  // QA-PERSIST-03
  it('an unconfirmed answer is not restored', async () => {
    const heard = await respond(context, startConversation(context, empty), 'B12');
    const restored = restoreConversation(
      context,
      heard.state.response,
      saveConversation(heard.state),
    );
    expect(restored.pending).toBeNull();
    expect(restored.response.shared).toEqual({});
    expect(at(restored)).toBe('Q1');
  });

  // QA-PERSIST-04
  it('a saved position that no longer applies falls back to the first open question', async () => {
    const s = await household('no');
    const restored = restoreConversation(context, s.response, {
      format: 1,
      cursor: { questionId: 'Q12', instanceId: 'gone' },
      history: [],
    });
    expect(restored.cursor).toBeNull();
    expect(restoreConversation(context, empty, 'garbage').cursor).toEqual({
      questionId: 'Q1',
      instanceId: null,
    });
  });
});

describe('branch dependency matrix', () => {
  // QA-BR-Q10
  it('Q10 Yes -> No leaves the person record for an explicit decision, then removal completes', async () => {
    let s = await finishPerson(await answer(await toQ19(), 'Q19', 'no'));
    expect(valid(s)).toBe(true);
    s = goTo(s, { questionId: 'Q10', instanceId: null });
    s = await answer(s, 'Q10', 'no');
    // Nothing is deleted automatically; the survey cannot be completed with the extra record.
    expect(s.response.instances).toHaveLength(1);
    expect(surplusInstances(context, s.response)).toEqual(['person-1']);
    expect(valid(s)).toBe(false);
    const removed = removePerson(context, s, 'person-1');
    expect(removed.event).toEqual({ kind: 'person_removed', instanceId: 'person-1' });
    expect(removed.state.response.instances).toEqual([]);
    expect(valid(removed.state)).toBe(true);
    const payload = await buildPayload(chwQuestionnaire, removed.state.response, {
      catalogs: testCatalogs,
    });
    expect(payload.shared).toMatchObject({ anyone_sick: false, members_took_medicine_60d: 0 });
    expect(payload.instances).toEqual([]);
  });

  // QA-BR-Q11
  it('lowering Q11 stops asking person questions until the user removes a record', async () => {
    let s = await household('yes', '2');
    s = await answer(s, 'Q12', 'Asha');
    s = goTo(s, { questionId: 'Q11', instanceId: null });
    s = await answer(s, 'Q11', '1');
    // Not stuck on Q11, and no person question is asked: the review offers the removal.
    expect(s.cursor).toBeNull();
    expect(surplusInstances(context, s.response)).toEqual(['person-1', 'person-2']);
    s = removePerson(context, s, 'person-2').state;
    expect(s.response.instances.map((i) => i.id)).toEqual(['person-1']);
    expect(s.cursor).toEqual({ questionId: 'Q13', instanceId: 'person-1' });
  });

  // QA-BR-Q10B
  it('a person record cannot be removed while the household answers include it', async () => {
    const s = await answer(await household('yes', '1'), 'Q12', 'A');
    expect(removePerson(context, s, 'person-1').event).toMatchObject({ kind: 'invalid' });
  });

  // QA-BR-Q16
  it('Q16 Yes asks ABHA fields; changing to No drops them from the payload', async () => {
    let s = await household('yes', '1');
    s = await answer(s, 'Q12', 'A');
    s = await answer(s, 'Q13', '30');
    s = await answer(s, 'Q14', 'male');
    s = await answer(s, 'Q15', 'farmer');
    s = await answer(s, 'Q16', 'yes');
    s = await answer(s, 'Q16_abha_number', '1234567890');
    s = await answer(s, 'Q16_year_of_birth', '1990');
    s = goTo(s, { questionId: 'Q16', instanceId: 'person-1' });
    s = await answer(s, 'Q16', 'no');
    expect(at(s)).toBe('Q17');
    const fields = (await buildPayload(chwQuestionnaire, s.response, { catalogs: testCatalogs }))
      .instances[0]?.fields;
    expect(fields).not.toHaveProperty('abha_number');
    // Kept in the draft (audit), not submitted.
    expect(person(s).Q16_abha_number).toBe('1234567890');
  });

  // QA-BR-Q17
  it('Q17 Others requires text; removing Others drops the text', async () => {
    let s = await answer(await toQ17(), 'Q17', 'fever and others');
    expect(at(s)).toBe('Q17_other');
    expect((await respond(context, s, ' ')).event.kind).not.toBe('interpreted');
    s = await answer(s, 'Q17_other', 'rash');
    s = goTo(s, { questionId: 'Q17', instanceId: 'person-1' });
    s = await answer(s, 'Q17', 'fever');
    const fields = (await buildPayload(chwQuestionnaire, s.response, { catalogs: testCatalogs }))
      .instances[0]?.fields;
    expect(fields).not.toHaveProperty('symptoms_other');
  });

  // QA-BR-Q20
  it('Q20 Self -> non-Self switches from Q25 to Q21 and drops Q25/Q26', async () => {
    let s = await answer(await toQ19(), 'Q19', 'yes');
    s = await answer(s, 'Q20', 'self');
    s = await answer(s, 'Q23', 'syrup');
    s = await answer(s, 'Q24', 'amoxicillin');
    s = await answer(s, 'Q25', 'yes');
    s = await answer(s, 'Q26', 'cough syrup');
    s = goTo(s, { questionId: 'Q20', instanceId: 'person-1' });
    s = await answer(s, 'Q20', 'pharmacy');
    expect(at(s)).toBe('Q21');
    s = await answer(s, 'Q21', 'no');
    expect(at(s)).toBe('Q27');
    const fields = (await buildPayload(chwQuestionnaire, s.response, { catalogs: testCatalogs }))
      .instances[0]?.fields;
    expect(fields).toMatchObject({ antibiotic_source: 'Pharmacy', has_prescription: false });
    expect(fields).not.toHaveProperty('self_medicine_name');
    expect(fields).not.toHaveProperty('medicine_name_without_prescription');
  });

  // QA-BR-Q21
  it('Q21 Yes -> No drops the prescription photo', async () => {
    let s = await answer(await toQ19(), 'Q19', 'yes');
    s = await answer(s, 'Q20', 'pharmacy');
    s = await answer(s, 'Q21', 'yes');
    s = await answer(s, 'Q22', {
      pick: {
        kind: 'photo',
        uri: 'file:///rx.jpg',
        mimeType: 'image/jpeg',
        recognizedText: null,
        extractedItems: [],
        reviewed: true,
      },
    });
    s = goTo(s, { questionId: 'Q21', instanceId: 'person-1' });
    s = await answer(s, 'Q21', 'no');
    const submission = await buildSubmission(chwQuestionnaire, s.response, {
      catalogs: testCatalogs,
    });
    expect(submission.attachments).toEqual([]);
    expect(submission.records[0]).not.toHaveProperty('prescription_image_data');
  });

  // QA-BR-Q19
  it('Q19 Yes -> No hides Q20-Q26 and submits antibiotic_names as []', async () => {
    let s = await answer(await toQ19(), 'Q19', 'yes');
    s = await answer(s, 'Q20', 'self');
    s = goTo(s, { questionId: 'Q19', instanceId: 'person-1' });
    s = await answer(s, 'Q19', 'no');
    expect(at(s)).toBe('Q27');
    const fields = (await buildPayload(chwQuestionnaire, s.response, { catalogs: testCatalogs }))
      .instances[0]?.fields;
    expect(fields).toMatchObject({ advised_short_course: false, antibiotic_names: [] });
    expect(fields).not.toHaveProperty('antibiotic_source');
    expect(fields).not.toHaveProperty('medicine_name');
  });

  // QA-BR-Q27
  it('Q27 No asks Q28; changing to Yes drops Q28 and its text', async () => {
    let s = await answer(await toQ19(), 'Q19', 'no');
    s = await answer(s, 'Q27', 'no');
    s = await answer(s, 'Q28', 'other');
    s = await answer(s, 'Q28_other', 'travel');
    s = goTo(s, { questionId: 'Q27', instanceId: 'person-1' });
    s = await answer(s, 'Q27', 'yes');
    expect(at(s)).toBe('Q29');
    const fields = (await buildPayload(chwQuestionnaire, s.response, { catalogs: testCatalogs }))
      .instances[0]?.fields;
    expect(fields).not.toHaveProperty('stop_reason');
    expect(fields).not.toHaveProperty('stop_reason_other');
  });

  // QA-BR-OTHERS
  it.each([
    ['Q35', 'others', 'Q35_other', 'first_place_sought_treatment_other'],
    ['Q40', 'other', 'Q40_other', 'unused_medicine_disposal_other'],
    ['Q46', 'others', 'Q46_other', 'barriers_other'],
  ])('%s Others asks %s text', async (questionId, spoken, otherId, otherKey) => {
    let s = await finishPerson(await answer(await toQ19(), 'Q19', 'no'));
    s = goTo(s, { questionId, instanceId: 'person-1' });
    s = await answer(s, questionId, spoken);
    expect(at(s)).toBe(otherId);
    s = await answer(s, otherId, 'some text');
    const fields = (await buildPayload(chwQuestionnaire, s.response, { catalogs: testCatalogs }))
      .instances[0]?.fields;
    expect(fields?.[otherKey]).toBe('some text');
  });

  // QA-BR-Q44
  it('Q44 Yes asks Q45; changing to No submits N/A', async () => {
    let s = await finishPerson(await answer(await toQ19(), 'Q19', 'no'));
    s = goTo(s, { questionId: 'Q44', instanceId: 'person-1' });
    s = await answer(s, 'Q44', 'yes');
    expect(at(s)).toBe('Q45');
    s = await answer(s, 'Q45', 'stock-out');
    let fields = (await buildPayload(chwQuestionnaire, s.response, { catalogs: testCatalogs }))
      .instances[0]?.fields;
    expect(fields?.reason_turned_away).toBe('Stock-out (no medicines available)');
    s = goTo(s, { questionId: 'Q44', instanceId: 'person-1' });
    s = await answer(s, 'Q44', 'no');
    fields = (await buildPayload(chwQuestionnaire, s.response, { catalogs: testCatalogs }))
      .instances[0]?.fields;
    expect(fields?.reason_turned_away).toBe('N/A');
  });
});

describe('questions without a loaded list (free text)', () => {
  // The real app's catalogs: every master list is empty.
  const noLists: ConversationContext = { ...context, catalogs: undefined as never };
  const say = async (state: ConversationState, questionId: string, text: string) => {
    expect(at(state)).toBe(questionId);
    const step = await respond(noLists, state, text);
    expect(step.event).toMatchObject({ kind: 'interpreted' });
    return confirm(noLists, step.state).state;
  };

  // QA-FREE-01
  it('writes State, District, Taluk, PHC, Occupation and antibiotics as said, and completes the survey', async () => {
    let s = startConversation(noLists, empty);
    s = await say(s, 'Q1', 'A1');
    s = await say(s, 'Q2', '1');
    s = await say(s, 'Q3', 'Ravi');
    s = confirm(noLists, propose(noLists, s, '2026-01-15').state).state;
    s = await say(s, 'Q5', 'Karnataka');
    s = await say(s, 'Q6', 'Mysuru');
    s = await say(s, 'Q7', 'Hunsur');
    s = await say(s, 'Q8', 'Hunsur town');
    s = await say(s, 'Q9', 'Bilikere PHC');
    s = await say(s, 'Q10', 'yes');
    s = await say(s, 'Q11', '1');
    s = await say(s, 'Q12', 'Lakshmi');
    s = await say(s, 'Q13', '30');
    s = await say(s, 'Q14', 'female');
    s = await say(s, 'Q15', 'ರೈತ');
    s = runCommand(noLists, s, 'skip').state;
    s = await say(s, 'Q17', 'fever');
    s = runCommand(noLists, s, 'skip').state;
    s = await say(s, 'Q19', 'yes');
    s = await say(s, 'Q20', 'pharmacy');
    s = await say(s, 'Q21', 'no');
    s = await say(s, 'Q23', 'paracetamol');
    s = await say(s, 'Q24', 'amoxicillin and azithromycin, amoxicillin');
    expect(at(s)).toBe('Q27');
    expect(person(s)).toMatchObject({ Q15: 'ರೈತ', Q24: ['amoxicillin', 'azithromycin'] });
    let rest = await say(s, 'Q27', 'yes');
    for (const id of ['Q29', 'Q30', 'Q31', 'Q32']) rest = await say(rest, id, 'no');
    rest = await say(rest, 'Q33', 'ignore and continue');
    rest = await say(rest, 'Q34', 'yes');
    rest = await say(rest, 'Q35', 'pharmacy');
    rest = await say(rest, 'Q36', 'no');
    rest = await say(rest, 'Q37', 'no');
    rest = await say(rest, 'Q38', 'never');
    rest = await say(rest, 'Q39', 'ease of access');
    rest = await say(rest, 'Q40', 'flush in the toilet');
    rest = await say(rest, 'Q41', 'doctor or nurse');
    rest = await say(rest, 'Q42', 'antibiotic resistance');
    rest = await say(rest, 'Q43', '1 - 2 hours');
    rest = await say(rest, 'Q44', 'no');
    rest = await say(rest, 'Q46', 'time constraints');
    expect(rest.cursor).toBeNull();
    expect(
      validateQuestionnaire(chwQuestionnaire, rest.response, { validators: chwValidators }).valid,
    ).toBe(true);

    const [record] = (await buildSubmission(chwQuestionnaire, rest.response)).records;
    expect(record).toMatchObject({
      state: 'Karnataka',
      state_lgd_code: null,
      district: 'Mysuru',
      taluk: 'Hunsur',
      nearest_health_facility: 'Bilikere PHC',
      occupation: 'ರೈತ',
      antibiotic_names: ['amoxicillin', 'azithromycin'],
    });
  });

  // QA-FREE-02
  it('questions with their own option lists still match only approved options', async () => {
    let s = startConversation(noLists, empty);
    s = await say(s, 'Q1', 'A1');
    s = await say(s, 'Q2', '1');
    s = await say(s, 'Q3', 'Ravi');
    s = confirm(noLists, propose(noLists, s, '2026-01-15').state).state;
    for (const [id, text] of [
      ['Q5', 'Karnataka'],
      ['Q6', 'Mysuru'],
      ['Q7', 'Hunsur'],
      ['Q8', 'Town'],
      ['Q9', 'PHC'],
      ['Q10', 'yes'],
      ['Q11', '1'],
      ['Q12', 'A'],
      ['Q13', '30'],
    ] as const)
      s = await say(s, id, text);
    // Q14 has its own options in the questionnaire, so free text is not accepted.
    expect((await respond(noLists, s, 'unknown')).event).toMatchObject({ kind: 'unmatched' });
  });
});

describe('submission contract', () => {
  // QA-API-01
  it('builds one record per person with household fields, independent people and photo attachments', async () => {
    let s = await household('yes', '2');
    for (const name of ['Asha', 'Bhima']) {
      s = await answer(s, 'Q12', name);
      s = await answer(s, 'Q13', '40');
      s = await answer(s, 'Q14', 'female');
      s = await answer(s, 'Q15', 'farmer');
      s = runCommand(context, s, 'skip').state;
      s = await answer(s, 'Q17', 'fever');
      s = runCommand(context, s, 'skip').state;
      s = await answer(s, 'Q19', 'no');
      s = await finishPerson(s);
    }
    expect(valid(s)).toBe(true);
    const submission = await buildSubmission(chwQuestionnaire, s.response, {
      catalogs: testCatalogs,
    });
    expect(submission.records.map((r) => [r.individual_code, r.individual_full_name])).toEqual([
      ['person-1', 'Asha'],
      ['person-2', 'Bhima'],
    ]);
    expect(submission.records.every((r) => r.household_code === 'A1')).toBe(true);
    // Fields the current survey_rows endpoint drops are reported, not hidden.
    expect(checkSurveyRowsContract(submission.records[0] ?? {}).dropped).toEqual(
      expect.arrayContaining(['state_lgd_code', 'district_lgd_code', 'taluk_lgd_code']),
    );
  });

  // QA-IMG-01
  it('checks prescription images against the server rules', () => {
    expect(checkPrescriptionImage({ mimeType: 'image/jpeg', size: 1000 })).toBeNull();
    expect(checkPrescriptionImage({ mimeType: 'image/heic', size: 1000 })).toMatch(/file type/);
    expect(
      checkPrescriptionImage({ mimeType: 'image/png', size: MAX_PRESCRIPTION_IMAGE_BYTES + 1 }),
    ).toMatch(/5 MB/);
    expect(checkPrescriptionImage({ mimeType: 'image/png', size: 0 })).toMatch(/empty/);
  });
});
