import { testDefinition, validShared } from '../../testing/fixtures';
import {
  confirm,
  type ConversationContext,
  goTo,
  propose,
  recordCaptureFailure,
  respond,
  runCommand,
  startConversation,
} from '../conversation';
import {
  canTransition,
  checkPath,
  PHASE_TRANSITIONS,
  restingPhase,
  sessionStartPhases,
  stepPhases,
  submissionPhases,
  SURVEY_PHASES,
  transition,
} from '../phase';

const context: ConversationContext = { definition: testDefinition };
const empty = { shared: {}, instances: [] };

describe('phase transition table', () => {
  // QA-SM-01
  it('defines transitions for every phase and only to known phases', () => {
    expect(Object.keys(PHASE_TRANSITIONS).sort()).toEqual([...SURVEY_PHASES].sort());
    for (const targets of Object.values(PHASE_TRANSITIONS))
      for (const target of targets) expect(SURVEY_PHASES).toContain(target);
    expect(SURVEY_PHASES).toHaveLength(24);
  });

  // QA-SM-02
  it('rejects illegal transitions and treats SUBMITTED as final', () => {
    expect(() => transition('AWAITING_INPUT', 'SUBMITTED')).toThrow(
      'Cannot go from AWAITING_INPUT to SUBMITTED.',
    );
    expect(() => transition('VALIDATING', 'ANSWER_SAVED')).toThrow();
    expect(PHASE_TRANSITIONS.SUBMITTED).toEqual([]);
    expect(canTransition('SUBMITTED', 'SUBMITTED')).toBe(true);
    expect(() => checkPath(['AWAITING_CONFIRMATION', 'ANSWER_SAVED', 'FINAL_REVIEW'])).toThrow();
  });

  // QA-SM-03
  it('every phase except SUBMITTED can be left, and every phase can be reached', () => {
    const reachable = new Set<string>(['SESSION_CREATED']);
    for (const targets of Object.values(PHASE_TRANSITIONS))
      targets.forEach((t) => reachable.add(t));
    expect([...reachable].sort()).toEqual([...SURVEY_PHASES].sort());
    for (const phase of SURVEY_PHASES)
      if (phase !== 'SUBMITTED') expect(PHASE_TRANSITIONS[phase].length).toBeGreaterThan(0);
  });

  // QA-SM-04
  it('submission outcomes', () => {
    expect(submissionPhases('pending_sync')).toEqual([
      'FINAL_REVIEW',
      'READY_TO_SUBMIT',
      'SUBMITTING',
      'PENDING_SYNC',
    ]);
    expect(canTransition('SYNC_FAILED', 'SUBMITTING')).toBe(true);
    expect(canTransition('SUBMITTING', 'READY_TO_SUBMIT')).toBe(true);
  });
});

describe('conversation steps follow the state machine', () => {
  // QA-SM-05
  it('a new session starts in the household and waits for input', () => {
    const state = startConversation(context, empty);
    expect(sessionStartPhases(context, state)).toEqual([
      'SESSION_CREATED',
      'HOUSEHOLD_IN_PROGRESS',
      'QUESTION_PRESENTED',
      'AWAITING_INPUT',
    ]);
  });

  // QA-SM-06
  it('speech -> transcription -> validation -> confirmation -> save -> branch evaluation', async () => {
    const before = startConversation(context, empty);
    const heard = await respond(context, before, 'North');
    expect(stepPhases(context, before, heard, 'speech')).toEqual([
      'AWAITING_INPUT',
      'CAPTURING_AUDIO',
      'TRANSCRIBING',
      'NORMALIZING',
      'VALIDATING',
      'AWAITING_CONFIRMATION',
    ]);
    const saved = confirm(context, heard.state);
    expect(stepPhases(context, heard.state, saved, 'control')).toEqual([
      'AWAITING_CONFIRMATION',
      'ANSWER_SAVED',
      'BRANCH_EVALUATION',
      'QUESTION_PRESENTED',
      'AWAITING_INPUT',
    ]);
  });

  // QA-SM-07
  it('an unmatched choice goes through option matching to the open selector', async () => {
    let state = startConversation(context, { shared: validShared, instances: [] });
    expect(state.cursor?.questionId).toBe('s-kind');
    const step = await respond(context, state, 'kind zebra');
    expect(stepPhases(context, state, step, 'text')).toEqual([
      'AWAITING_INPUT',
      'NORMALIZING',
      'MATCHING_OPTIONS',
      'FALLBACK_SELECTOR_OPEN',
    ]);
    state = step.state;
    const picked = propose(context, state, 'b');
    expect(stepPhases(context, state, picked, 'pick')).toEqual([
      'FALLBACK_SELECTOR_OPEN',
      'VALIDATING',
      'AWAITING_CONFIRMATION',
    ]);
    const done = confirm(context, picked.state);
    expect(stepPhases(context, picked.state, done, 'control')).toEqual([
      'AWAITING_CONFIRMATION',
      'ANSWER_SAVED',
      'BRANCH_EVALUATION',
      'FINAL_REVIEW',
    ]);
    expect(restingPhase(context, done.state)).toBe('FINAL_REVIEW');
    const corrected = goTo(done.state, { questionId: 's-name', instanceId: null });
    expect(restingPhase(context, corrected)).toBe('AWAITING_INPUT');
  });

  // QA-SM-08
  it('capture failures return to waiting or open manual input', () => {
    const state = startConversation(context, empty);
    const first = recordCaptureFailure(context, state, 'no_speech');
    expect(stepPhases(context, state, first, 'speech')).toEqual([
      'AWAITING_INPUT',
      'CAPTURING_AUDIO',
      'AWAITING_INPUT',
    ]);
    const second = recordCaptureFailure(context, first.state, 'no_speech');
    expect(stepPhases(context, first.state, second, 'speech')).toEqual([
      'AWAITING_INPUT',
      'CAPTURING_AUDIO',
      'AWAITING_MANUAL_INPUT',
    ]);
  });

  // QA-SM-09
  it('commands and invalid answers produce legal paths', async () => {
    const state = startConversation(context, empty);
    for (const step of [
      runCommand(context, state, 'repeat'),
      runCommand(context, state, 'stop'),
      runCommand(context, state, 'back'),
      await respond(context, state, 'x'),
    ]) {
      expect(() => stepPhases(context, state, step, 'text')).not.toThrow();
      expect(() => stepPhases(context, state, step, 'control')).not.toThrow();
    }
  });
});
