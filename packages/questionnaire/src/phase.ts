import {
  type ConversationContext,
  type ConversationState,
  type ConversationStep,
  currentQuestion,
} from './conversation';
import { QuestionnaireError } from './errors';
import { hasSelector } from './recovery';

/** Every phase a survey session can be in. */
export const SURVEY_PHASES = [
  'SESSION_CREATED',
  'HOUSEHOLD_IN_PROGRESS',
  'INDIVIDUAL_IN_PROGRESS',
  'QUESTION_PRESENTED',
  'AWAITING_INPUT',
  'CAPTURING_AUDIO',
  'TRANSCRIBING',
  'NORMALIZING',
  'MATCHING_OPTIONS',
  'VALIDATING',
  'AWAITING_CONFIRMATION',
  'FALLBACK_SELECTOR_OPEN',
  'AWAITING_MANUAL_INPUT',
  'DOCUMENT_CAPTURE',
  'OCR_PROCESSING',
  'OCR_REVIEW',
  'ANSWER_SAVED',
  'BRANCH_EVALUATION',
  'FINAL_REVIEW',
  'READY_TO_SUBMIT',
  'SUBMITTING',
  'SUBMITTED',
  'PENDING_SYNC',
  'SYNC_FAILED',
] as const;

export type SurveyPhase = (typeof SURVEY_PHASES)[number];

/** Phases where the survey waits for the user on the current question. */
const waiting = [
  'AWAITING_INPUT',
  'AWAITING_CONFIRMATION',
  'FALLBACK_SELECTOR_OPEN',
  'AWAITING_MANUAL_INPUT',
  'DOCUMENT_CAPTURE',
] as const satisfies readonly SurveyPhase[];
const resting = [...waiting, 'FINAL_REVIEW'] as const satisfies readonly SurveyPhase[];
/** What a waiting phase can lead to: speech, typing, an on-screen pick, a command button. */
const fromWaiting = [
  'CAPTURING_AUDIO',
  'NORMALIZING',
  'VALIDATING',
  'QUESTION_PRESENTED',
  'BRANCH_EVALUATION',
  ...resting,
] as const satisfies readonly SurveyPhase[];

/** Every allowed transition. Anything else is a programming error. */
export const PHASE_TRANSITIONS: Readonly<Record<SurveyPhase, readonly SurveyPhase[]>> = {
  SESSION_CREATED: ['HOUSEHOLD_IN_PROGRESS', 'INDIVIDUAL_IN_PROGRESS', 'FINAL_REVIEW'],
  HOUSEHOLD_IN_PROGRESS: ['QUESTION_PRESENTED'],
  INDIVIDUAL_IN_PROGRESS: ['QUESTION_PRESENTED'],
  QUESTION_PRESENTED: resting,
  AWAITING_INPUT: fromWaiting,
  AWAITING_CONFIRMATION: [...fromWaiting, 'ANSWER_SAVED'],
  FALLBACK_SELECTOR_OPEN: fromWaiting,
  AWAITING_MANUAL_INPUT: fromWaiting,
  DOCUMENT_CAPTURE: [...fromWaiting, 'OCR_PROCESSING'],
  CAPTURING_AUDIO: ['TRANSCRIBING', ...waiting],
  TRANSCRIBING: ['NORMALIZING', ...waiting],
  NORMALIZING: [
    'MATCHING_OPTIONS',
    'VALIDATING',
    'QUESTION_PRESENTED',
    'ANSWER_SAVED',
    'BRANCH_EVALUATION',
    ...resting,
  ],
  MATCHING_OPTIONS: ['VALIDATING', ...waiting],
  VALIDATING: waiting,
  OCR_PROCESSING: ['OCR_REVIEW', 'DOCUMENT_CAPTURE'],
  OCR_REVIEW: ['VALIDATING', 'DOCUMENT_CAPTURE', 'OCR_PROCESSING'],
  ANSWER_SAVED: ['BRANCH_EVALUATION'],
  BRANCH_EVALUATION: [
    'HOUSEHOLD_IN_PROGRESS',
    'INDIVIDUAL_IN_PROGRESS',
    'QUESTION_PRESENTED',
    'FINAL_REVIEW',
  ],
  FINAL_REVIEW: ['READY_TO_SUBMIT', 'QUESTION_PRESENTED', 'BRANCH_EVALUATION', 'NORMALIZING'],
  READY_TO_SUBMIT: [
    'SUBMITTING',
    'FINAL_REVIEW',
    'QUESTION_PRESENTED',
    'BRANCH_EVALUATION',
    'NORMALIZING',
  ],
  // Back to READY_TO_SUBMIT when saving on the phone fails; the answers are kept.
  SUBMITTING: ['SUBMITTED', 'PENDING_SYNC', 'SYNC_FAILED', 'READY_TO_SUBMIT'],
  PENDING_SYNC: ['SUBMITTING', 'SUBMITTED', 'SYNC_FAILED'],
  SYNC_FAILED: ['SUBMITTING', 'PENDING_SYNC'],
  SUBMITTED: [],
};

export function canTransition(from: SurveyPhase, to: SurveyPhase): boolean {
  return from === to || PHASE_TRANSITIONS[from].includes(to);
}

/** Returns `to` if the transition is allowed; throws otherwise. */
export function transition(from: SurveyPhase, to: SurveyPhase): SurveyPhase {
  if (!canTransition(from, to)) {
    throw new QuestionnaireError('invalid_transition', `Cannot go from ${from} to ${to}.`);
  }
  return to;
}

/** Checks a whole path and drops repeated phases. Throws on the first illegal step. */
export function checkPath(path: readonly SurveyPhase[]): SurveyPhase[] {
  const result: SurveyPhase[] = [];
  for (const phase of path) {
    const last = result.at(-1);
    if (last === undefined) result.push(phase);
    else if (last !== phase) result.push(transition(last, phase));
  }
  return result;
}

/** The phase a conversation rests in while it waits for the user. */
export function restingPhase(context: ConversationContext, state: ConversationState): SurveyPhase {
  const asked = currentQuestion(context, state);
  if (asked === null) return 'FINAL_REVIEW';
  if (state.pending !== null) return 'AWAITING_CONFIRMATION';
  if (state.fallback !== null)
    return state.fallback.mode === 'selector' ? 'FALLBACK_SELECTOR_OPEN' : 'AWAITING_MANUAL_INPUT';
  if (asked.question.type === 'photo') return 'DOCUMENT_CAPTURE';
  return 'AWAITING_INPUT';
}

/** The phases from a new (or resumed) session to its first question. */
export function sessionStartPhases(
  context: ConversationContext,
  state: ConversationState,
): SurveyPhase[] {
  if (state.cursor === null) return checkPath(['SESSION_CREATED', 'FINAL_REVIEW']);
  return checkPath([
    'SESSION_CREATED',
    state.cursor.instanceId === null ? 'HOUSEHOLD_IN_PROGRESS' : 'INDIVIDUAL_IN_PROGRESS',
    'QUESTION_PRESENTED',
    restingPhase(context, state),
  ]);
}

/** How the input for a step arrived. `control` is a button (repeat, back, skip, confirm...). */
export type StepInput = 'speech' | 'text' | 'pick' | 'control';

/**
 * The phases one conversation step went through, from the resting phase before it to
 * the resting phase after it. Every hop is checked against {@link PHASE_TRANSITIONS}.
 */
export function stepPhases(
  context: ConversationContext,
  before: ConversationState,
  step: ConversationStep,
  input: StepInput,
): SurveyPhase[] {
  const start = restingPhase(context, before);
  const end = restingPhase(context, step.state);
  const asked = currentQuestion(context, before);
  const choice = asked !== null && hasSelector(asked.question);
  const path: SurveyPhase[] = [start];
  if (input === 'speech') path.push('CAPTURING_AUDIO', 'TRANSCRIBING', 'NORMALIZING');
  else if (input === 'text') path.push('NORMALIZING');

  const presentNext = () => {
    path.push('BRANCH_EVALUATION');
    const next = step.state.cursor;
    if (next === null) {
      path.push('FINAL_REVIEW');
      return;
    }
    if (before.cursor === null || next.instanceId !== before.cursor.instanceId)
      path.push(next.instanceId === null ? 'HOUSEHOLD_IN_PROGRESS' : 'INDIVIDUAL_IN_PROGRESS');
    path.push('QUESTION_PRESENTED', end);
  };

  switch (step.event.kind) {
    case 'interpreted':
      if (input !== 'pick' && choice) path.push('MATCHING_OPTIONS');
      path.push('VALIDATING', end);
      break;
    case 'unmatched':
    case 'ambiguous':
      path.push('MATCHING_OPTIONS', end);
      break;
    case 'invalid':
      if (path.at(-1) !== 'FINAL_REVIEW') path.push('VALIDATING');
      path.push(end);
      break;
    case 'confirmed':
      path.push('ANSWER_SAVED');
      presentNext();
      break;
    case 'skipped':
    case 'person_removed':
      presentNext();
      break;
    case 'capture_failed':
      path.splice(1, path.length - 1, 'CAPTURING_AUDIO', end);
      break;
    case 'went_back':
    case 'repeat':
    case 'changed':
    case 'resumed':
    case 'selector_opened':
    case 'selector_closed':
      path.push(end === 'FINAL_REVIEW' ? 'FINAL_REVIEW' : 'QUESTION_PRESENTED', end);
      break;
    case 'paused':
    case 'not_spoken':
    case 'nothing_to_confirm':
      path.push(end);
      break;
  }
  return checkPath(path);
}

/** The outcome of handing a completed survey over for submission. */
export type SubmissionOutcome = 'submitted' | 'pending_sync' | 'sync_failed';

/** Phases from the final review to the submission outcome. */
export function submissionPhases(outcome: SubmissionOutcome): SurveyPhase[] {
  const last: Record<SubmissionOutcome, SurveyPhase> = {
    submitted: 'SUBMITTED',
    pending_sync: 'PENDING_SYNC',
    sync_failed: 'SYNC_FAILED',
  };
  return checkPath(['FINAL_REVIEW', 'READY_TO_SUBMIT', 'SUBMITTING', last[outcome]]);
}
