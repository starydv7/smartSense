import {
  expectedInstanceCount,
  isEmptyAnswer,
  removeInstance,
  setAnswer,
  syncInstances,
} from './answers';
import { computeVisibility, isApplicable, type Visibility } from './conditions';
import {
  type Answers,
  type AnswerValue,
  type BilingualLabel,
  type ChoiceOption,
  DEFAULT_YES_NO_LABELS,
  displayLabel,
  indexQuestions,
  isChoiceQuestion,
  type OptionCatalogs,
  type Question,
  type QuestionnaireDefinition,
  resolveOptions,
  type ResponseAnswers,
  type Section,
} from './definition';
import {
  matchOptions,
  normalizeSpeech,
  parseSpokenNumber,
  parseYesNo,
  stripPrefixes,
  toCode,
} from './language';
import {
  type Attempts,
  type CaptureFailure,
  captureFailureMessage,
  decideRecovery,
  DEFAULT_RETRY_POLICY,
  type FailureKind,
  hasSelector,
  NO_ATTEMPTS,
  type RecoveryAction,
  type RetryPolicy,
} from './recovery';
import { validateAnswer, validateQuestionnaire, type ValidatorRegistry } from './validation';

/** One question to ask: shared (`instanceId: null`) or for one repeat instance. */
export interface Cursor {
  readonly questionId: string;
  readonly instanceId: string | null;
}

export interface ConversationContext {
  readonly definition: QuestionnaireDefinition;
  readonly validators?: ValidatorRegistry;
  readonly catalogs?: OptionCatalogs;
  /** Ids for repeat instances added when the count question changes. */
  readonly generateInstanceId?: () => string;
  /** Retry limits; unset limits use {@link DEFAULT_RETRY_POLICY}. */
  readonly retryPolicy?: Partial<RetryPolicy>;
}

/**
 * The manual fallback for the current question: its full approved option list
 * (`selector`) or the keyboard / on-screen control (`manual`). Voice stays available.
 */
export interface FallbackState {
  readonly mode: 'selector' | 'manual';
  /** Why it opened: a failure, or `requested` when the user opened it. */
  readonly reason: FailureKind | 'requested';
  /** What was heard or typed, kept so it can be corrected instead of said again. */
  readonly transcript: string | null;
  /** Spoken parts that matched no option. */
  readonly unmatched: readonly string[];
  /** Option values the answer could mean, when ambiguous. */
  readonly candidates: readonly string[];
}

/** An interpreted, validated answer waiting for the user to confirm it. */
export interface PendingAnswer {
  readonly value: AnswerValue;
  /** How the answer is read back, e.g. "Fever (>38.3°C or >101°F) / ಜ್ವರ". */
  readonly display: string;
}

export interface ConversationState {
  readonly response: ResponseAnswers;
  /** The question being asked, or `null` when every applicable question is done. */
  readonly cursor: Cursor | null;
  readonly pending: PendingAnswer | null;
  /** Multi-choice options already recognised while unmatched words are asked again. */
  readonly partial: readonly string[] | null;
  /** Questions answered so far, in order, for "go back". */
  readonly history: readonly Cursor[];
  /** Optional questions the user chose to skip, as `instanceId/questionId` keys. */
  readonly skipped: readonly string[];
  /** True after "stop"; nothing is lost, and any input resumes. */
  readonly paused: boolean;
  /** Open manual fallback for the current question, or `null`. */
  readonly fallback: FallbackState | null;
  /** Failure counters for the current question. */
  readonly attempts: Attempts;
}

export type ConversationEvent =
  /** The answer was understood and validated; it is waiting for confirmation. */
  | { readonly kind: 'interpreted'; readonly display: string }
  /**
   * Some or all words matched no option. Matched options are kept; the full list opens
   * (`action: 'open_selector'`) so the rest can be picked or said again. Nothing was dropped.
   */
  | {
      readonly kind: 'unmatched';
      readonly unmatched: readonly string[];
      readonly matched: readonly string[];
      readonly action: RecoveryAction;
    }
  /** The answer could mean several options; the full list opens. */
  | {
      readonly kind: 'ambiguous';
      readonly candidates: readonly string[];
      readonly action: RecoveryAction;
    }
  | { readonly kind: 'invalid'; readonly message: string; readonly action?: RecoveryAction }
  /** Speech capture failed; `action` says how to continue. */
  | {
      readonly kind: 'capture_failed';
      readonly failure: CaptureFailure;
      readonly action: RecoveryAction;
      readonly message: string;
    }
  | { readonly kind: 'selector_opened' }
  /** The list was closed without choosing; the question stays unanswered. */
  | { readonly kind: 'selector_closed' }
  /** A household member record was removed on the user's explicit request. */
  | { readonly kind: 'person_removed'; readonly instanceId: string }
  /** This question is answered with an on-screen control (date picker, photo), not speech. */
  | { readonly kind: 'not_spoken' }
  | { readonly kind: 'confirmed'; readonly next: Cursor | null }
  | { readonly kind: 'skipped'; readonly next: Cursor | null }
  | { readonly kind: 'changed' }
  | { readonly kind: 'went_back' }
  | { readonly kind: 'repeat' }
  | { readonly kind: 'paused' }
  | { readonly kind: 'resumed' }
  | { readonly kind: 'nothing_to_confirm' };

export interface ConversationStep {
  readonly state: ConversationState;
  readonly event: ConversationEvent;
}

// ---------------------------------------------------------------------------
// Answer understanding: a strict, structured contract

/**
 * What an answer-understanding engine is given. It contains only the active question,
 * its options and what the user said, never other answers, so an external AI
 * provider would receive no unrelated survey data.
 */
export interface UnderstandingRequest {
  readonly question: Question;
  readonly options: readonly ChoiceOption[];
  readonly yesNoLabels: { readonly yes: BilingualLabel; readonly no: BilingualLabel };
  readonly utterance: string;
  /** Multi-choice options already recognised in earlier turns of this question. */
  readonly partial: readonly string[];
}

/**
 * Structured result of understanding one answer. It is a proposal only: the engine
 * still validates it with the questionnaire rules and asks the user to confirm it.
 */
export interface Interpretation {
  readonly questionId: string;
  /** What the user said. */
  readonly raw: string;
  readonly status: 'understood' | 'unmatched' | 'ambiguous' | 'unclear' | 'not_spoken';
  /** Normalized answer (English values, English digits), when `understood`. */
  readonly value?: AnswerValue;
  /** Option values recognised (choice questions). */
  readonly matched: readonly string[];
  /** Spoken parts that match nothing. */
  readonly unmatched: readonly string[];
  /** Possible options, when `ambiguous`. */
  readonly candidates: readonly string[];
  /** `high` for exact rule matches; AI providers may report `medium` or `low`. */
  readonly confidence: 'high' | 'medium' | 'low' | 'none';
  readonly needsClarification: boolean;
  /** Clarification to show, when `unclear`. */
  readonly message?: string;
}

/** Turns an utterance into an {@link Interpretation}. Implementations may call an AI service. */
export interface AnswerUnderstanding {
  understand(request: UnderstandingRequest): Promise<Interpretation>;
}

/**
 * Deterministic understanding with the questionnaire's own option lists: English or
 * Kannada option names (several per sentence for multi-choice), Kannada digits and
 * number words, spoken codes and letters, and "my name is ..." style prefixes.
 */
export function interpretAnswer(request: UnderstandingRequest): Interpretation {
  const { question, options, utterance } = request;
  const base = {
    questionId: question.id,
    raw: utterance,
    matched: [],
    unmatched: [],
    candidates: [],
  };
  const understood = (value: AnswerValue, matched: readonly string[] = []): Interpretation => ({
    ...base,
    status: 'understood',
    value,
    matched,
    confidence: 'high',
    needsClarification: false,
  });
  const unclear = (message: string): Interpretation => ({
    ...base,
    status: 'unclear',
    confidence: 'none',
    needsClarification: true,
    message,
  });

  switch (question.type) {
    case 'date':
    case 'photo':
      return { ...base, status: 'not_spoken', confidence: 'none', needsClarification: true };
    case 'text': {
      const spoken = question.spokenInput;
      const value =
        question.charset !== undefined
          ? toCode(utterance, spoken?.kannadaLetters === true)
          : stripPrefixes(utterance, spoken?.stripPrefixes ?? []);
      return value === ''
        ? unclear('I did not catch that. Please say the answer again.')
        : understood(value);
    }
    case 'number': {
      const value = parseSpokenNumber(utterance, question.spokenInput?.kannadaNumberWords === true);
      return value === null ? unclear('Please say a whole number.') : understood(value);
    }
    case 'yes_no': {
      const list = (label: BilingualLabel) => [
        label.label,
        ...(label.labelKn === undefined ? [] : [label.labelKn]),
      ];
      const value = parseYesNo(utterance, {
        yes: list(request.yesNoLabels.yes),
        no: list(request.yesNoLabels.no),
      });
      return value === null
        ? {
            ...base,
            status: 'unmatched',
            unmatched: [utterance.trim()],
            confidence: 'none',
            needsClarification: true,
          }
        : understood(value);
    }
    case 'single_choice':
    case 'multi_choice':
      if (options.length === 0) {
        // No list loaded yet: keep exactly what was said, for the user to check.
        const value = freeTextChoice(question.type, utterance, request.partial);
        return value === null
          ? unclear('I did not catch that. Please say the answer again.')
          : understood(value);
      }
      return interpretChoice(request, base, understood);
  }
}

/** Free-text answer for a choice question without a list: one text, or several split at "and"/commas. */
function freeTextChoice(
  type: 'single_choice' | 'multi_choice',
  utterance: string,
  partial: readonly string[],
): AnswerValue | null {
  const text = utterance.trim().replace(/\s+/g, ' ');
  if (text === '') return null;
  if (type === 'single_choice') return text;
  const parts = text
    .split(/\s*(?:,|;|\band\b|\balso\b|ಮತ್ತು)\s*/i)
    .map((part) => part.trim())
    .filter((part) => part !== '');
  const combined = [...new Set([...partial, ...parts])];
  return combined.length === 0 ? null : combined;
}

/** Matches a spoken answer against the approved options of a choice question. */
function interpretChoice(
  request: UnderstandingRequest,
  base: Pick<Interpretation, 'questionId' | 'raw' | 'matched' | 'unmatched' | 'candidates'>,
  understood: (value: AnswerValue, matched?: readonly string[]) => Interpretation,
): Interpretation {
  const { question, options, utterance } = request;
  switch (question.type) {
    case 'single_choice': {
      const { matched, unmatched } = matchOptions(options, utterance);
      if (matched.length === 1 && matched[0] !== undefined) return understood(matched[0], matched);
      if (matched.length > 1) {
        return {
          ...base,
          status: 'ambiguous',
          matched,
          candidates: matched,
          confidence: 'low',
          needsClarification: true,
        };
      }
      return {
        ...base,
        status: 'unmatched',
        unmatched: unmatched.length > 0 ? unmatched : [utterance.trim()],
        confidence: 'none',
        needsClarification: true,
      };
    }
    case 'multi_choice': {
      const { matched, unmatched } = matchOptions(options, utterance);
      const combined = [...new Set([...request.partial, ...matched])];
      if (unmatched.length > 0 || combined.length === 0) {
        return {
          ...base,
          status: 'unmatched',
          matched: combined,
          unmatched: unmatched.length > 0 ? unmatched : [utterance.trim()],
          confidence: combined.length > 0 ? 'low' : 'none',
          needsClarification: true,
        };
      }
      return understood(combined, combined);
    }
    default:
      return { ...base, status: 'unclear', confidence: 'none', needsClarification: true };
  }
}

/** The built-in, offline {@link AnswerUnderstanding}. */
export const ruleBasedUnderstanding: AnswerUnderstanding = {
  understand: async (request) => interpretAnswer(request),
};

// ---------------------------------------------------------------------------
// Orchestration: the questionnaire rules decide what is asked

const stepKey = (cursor: Cursor) => `${cursor.instanceId ?? ''}/${cursor.questionId}`;

/** Every question that currently applies, in the order it is asked: shared first, then each instance. */
export function listSteps(
  definition: QuestionnaireDefinition,
  response: ResponseAnswers,
  visibility?: Visibility,
): Cursor[] {
  const applicable = visibility ?? computeVisibility(definition, response);
  const steps: Cursor[] = [];
  const walk = (sections: readonly Section[], instanceId: string | null) => {
    for (const section of sections) {
      for (const question of section.questions) {
        if (isApplicable(applicable, question.id, instanceId ?? undefined))
          steps.push({ questionId: question.id, instanceId });
      }
    }
  };
  walk(
    definition.sections.filter((section) => section.repeatable !== true),
    null,
  );
  for (const instance of response.instances) {
    walk(
      definition.sections.filter((section) => section.repeatable === true),
      instance.id,
    );
  }
  return steps;
}

const sameCursor = (a: Cursor | null, b: Cursor | null) =>
  a !== null && b !== null && a.questionId === b.questionId && a.instanceId === b.instanceId;

function validationOptions(context: ConversationContext) {
  return {
    ...(context.validators === undefined ? {} : { validators: context.validators }),
    ...(context.catalogs === undefined ? {} : { catalogs: context.catalogs }),
  };
}

function ownAnswers(response: ResponseAnswers, instanceId: string | null): Answers {
  return instanceId === null
    ? response.shared
    : (response.instances.find((i) => i.id === instanceId)?.answers ?? {});
}

/** Applicable answers a question can see: the shared ones, plus its own instance's. */
function scopeAnswers(
  definition: QuestionnaireDefinition,
  response: ResponseAnswers,
  instanceId: string | null,
): Answers {
  const visibility = computeVisibility(definition, response);
  const answers: Record<string, AnswerValue> = {};
  for (const [id, value] of Object.entries(response.shared))
    if (visibility.shared.has(id)) answers[id] = value;
  if (instanceId !== null) {
    for (const [id, value] of Object.entries(ownAnswers(response, instanceId))) {
      if (isApplicable(visibility, id, instanceId)) answers[id] = value;
    }
  }
  return answers;
}

/**
 * Steps that still need the user: invalid answers (including required ones that are
 * missing) and unanswered optional questions that were not skipped.
 */
function openSteps(
  context: ConversationContext,
  response: ResponseAnswers,
  skipped: readonly string[],
): Cursor[] {
  const validation = validateQuestionnaire(
    context.definition,
    response,
    validationOptions(context),
  );
  // A record-count mismatch is resolved in the review (remove a record or change the
  // count), not by asking the count question again and again.
  const hasError = (step: Cursor) =>
    validation.errors.some(
      (error) =>
        error.code !== 'instance_count' &&
        error.questionId === step.questionId &&
        error.instanceId === step.instanceId,
    );
  // While there are more person records than the household answers allow, their
  // questions are not asked: the user first decides which record to remove.
  const surplus = surplusInstances(context, response).length > 0;
  return listSteps(context.definition, response).filter(
    (step) =>
      (!surplus || step.instanceId === null) &&
      (hasError(step) ||
        (isEmptyAnswer(ownAnswers(response, step.instanceId)[step.questionId]) &&
          !skipped.includes(stepKey(step)))),
  );
}

function countApplies(definition: QuestionnaireDefinition, response: ResponseAnswers): boolean {
  const id = definition.repeat?.countQuestionId;
  return id !== undefined && computeVisibility(definition, response).shared.has(id);
}

function sync(context: ConversationContext, response: ResponseAnswers): ResponseAnswers {
  return syncInstances(
    context.definition,
    response,
    countApplies(context.definition, response),
    context.generateInstanceId,
  );
}

/**
 * Starts, or resumes from saved answers, at the first applicable question that still
 * needs an answer. Confirmed answers are never asked again. Returns a finished state
 * (`cursor: null`) when nothing is left.
 */
export function startConversation(
  context: ConversationContext,
  response: ResponseAnswers,
): ConversationState {
  const synced = sync(context, response);
  return {
    response: synced,
    cursor: openSteps(context, synced, [])[0] ?? null,
    pending: null,
    partial: null,
    history: [],
    skipped: [],
    paused: false,
    fallback: null,
    attempts: NO_ATTEMPTS,
  };
}

/**
 * The question as seen by the recovery policy. A choice question whose list is not
 * loaded has nothing to pick from, so it recovers like a text question.
 */
function decisionQuestion(asked: AskedQuestion): Question {
  const choice = asked.question.type === 'single_choice' || asked.question.type === 'multi_choice';
  return choice && asked.options.length === 0
    ? ({ id: asked.question.id, type: 'text', label: asked.question.label } as Question)
    : asked.question;
}

function policyOf(context: ConversationContext): RetryPolicy {
  return { ...DEFAULT_RETRY_POLICY, ...context.retryPolicy };
}

/** Applies a recovery decision: updates the counters and opens the manual fallback when needed. */
function recover(
  context: ConversationContext,
  state: ConversationState,
  question: Question,
  failure: FailureKind,
  details: Partial<Pick<FallbackState, 'transcript' | 'unmatched' | 'candidates'>> = {},
): { readonly state: ConversationState; readonly action: RecoveryAction } {
  const { attempts, action } = decideRecovery(question, failure, state.attempts, policyOf(context));
  const opens = action === 'open_selector' || action === 'manual_input';
  const fallback: FallbackState | null = opens
    ? {
        mode: action === 'open_selector' ? 'selector' : 'manual',
        reason: failure,
        transcript: details.transcript ?? state.fallback?.transcript ?? null,
        unmatched: details.unmatched ?? [],
        candidates: details.candidates ?? [],
      }
    : state.fallback;
  return { state: { ...state, attempts, fallback }, action };
}

export interface AskedQuestion {
  readonly question: Question;
  readonly section: Section;
  readonly instanceId: string | null;
  /** Options that currently apply, for choice questions. */
  readonly options: readonly ChoiceOption[];
  readonly answer: AnswerValue | undefined;
}

/** Details of the question at the cursor. */
export function currentQuestion(
  context: ConversationContext,
  state: ConversationState,
): AskedQuestion | null {
  if (state.cursor === null) return null;
  const location = indexQuestions(context.definition).get(state.cursor.questionId);
  if (location === undefined) return null;
  const scope = scopeAnswers(context.definition, state.response, state.cursor.instanceId);
  return {
    question: location.question,
    section: location.section,
    instanceId: state.cursor.instanceId,
    options: isChoiceQuestion(location.question)
      ? resolveOptions(location.question, scope, context.catalogs)
      : [],
    answer: ownAnswers(state.response, state.cursor.instanceId)[location.question.id],
  };
}

/** Reads an answer back for confirmation, with bilingual option labels. */
export function describeAnswer(
  context: ConversationContext,
  asked: AskedQuestion,
  value: AnswerValue,
): string {
  const labels = context.definition.yesNoLabels ?? DEFAULT_YES_NO_LABELS;
  const option = (item: string) => {
    const found = asked.options.find((candidate) => candidate.value === item);
    return found === undefined ? item : displayLabel(found);
  };
  if (asked.question.type === 'yes_no')
    return displayLabel(value === true ? labels.yes : labels.no);
  if (Array.isArray(value)) return value.map(option).join(', ');
  if (asked.question.type === 'single_choice' && typeof value === 'string') return option(value);
  if (typeof value === 'object') return 'the attached photo';
  return String(value);
}

/**
 * Validates a candidate answer with the questionnaire rules before offering it for
 * confirmation. `source` is where it came from: a spoken/typed answer (`transcript`),
 * or an on-screen pick, which keeps an open option list open so a rejected pick can be
 * corrected in the same list.
 */
function offer(
  context: ConversationContext,
  state: ConversationState,
  asked: AskedQuestion,
  value: AnswerValue,
  source: { readonly transcript: string } | 'pick' | 'recheck',
): ConversationStep {
  const scope = scopeAnswers(context.definition, state.response, asked.instanceId);
  const error = validateAnswer(
    asked.question,
    { sectionId: asked.section.id, instanceId: asked.instanceId },
    value,
    { ...scope, [asked.question.id]: value },
    validationOptions(context),
  );
  if (error !== null) {
    if (source === 'recheck') return { state, event: { kind: 'invalid', message: error.message } };
    const recovered = recover(
      context,
      { ...state, pending: null },
      decisionQuestion(asked),
      'invalid_answer',
      {
        ...(typeof source === 'object' ? { transcript: source.transcript } : {}),
      },
    );
    return {
      state: recovered.state,
      event: { kind: 'invalid', message: error.message, action: recovered.action },
    };
  }
  const display = describeAnswer(context, asked, value);
  return {
    state: {
      ...state,
      pending: { value, display },
      partial: null,
      fallback: source === 'pick' || source === 'recheck' ? state.fallback : null,
    },
    event: { kind: 'interpreted', display },
  };
}

/** Builds the request for an answer-understanding engine for the current question. */
export function understandingRequest(
  context: ConversationContext,
  state: ConversationState,
  utterance: string,
): UnderstandingRequest | null {
  const asked = currentQuestion(context, state);
  if (asked === null) return null;
  return {
    question: asked.question,
    options: asked.options,
    yesNoLabels: context.definition.yesNoLabels ?? DEFAULT_YES_NO_LABELS,
    utterance,
    partial: state.partial ?? [],
  };
}

/**
 * Applies an interpretation to the current question. Understood answers are validated
 * and offered for confirmation; anything else asks for clarification. Interpretations
 * for a different question are ignored, so an AI cannot answer the wrong question.
 */
export function applyInterpretation(
  context: ConversationContext,
  state: ConversationState,
  interpretation: Interpretation,
): ConversationStep {
  const asked = currentQuestion(context, state);
  if (asked === null || interpretation.questionId !== asked.question.id)
    return { state, event: { kind: 'nothing_to_confirm' } };
  const labelOf = (value: string) => {
    const found = asked.options.find((option) => option.value === value);
    return found === undefined ? value : displayLabel(found);
  };
  const transcript = interpretation.raw;
  const notUnderstood = (message: string): ConversationStep => {
    const recovered = recover(context, state, decisionQuestion(asked), 'not_understood', {
      transcript,
    });
    return {
      state: recovered.state,
      event: { kind: 'invalid', message, action: recovered.action },
    };
  };
  switch (interpretation.status) {
    case 'understood':
      return interpretation.value === undefined || interpretation.needsClarification
        ? notUnderstood('Please say the answer again.')
        : offer(context, state, asked, interpretation.value, { transcript });
    case 'not_spoken':
      return { state, event: { kind: 'not_spoken' } };
    case 'ambiguous': {
      // Only approved options can be candidates; anything else an AI suggests is dropped.
      const candidates = interpretation.candidates.filter((value) =>
        asked.options.some((option) => option.value === value),
      );
      const recovered = recover(
        context,
        { ...state, pending: null },
        decisionQuestion(asked),
        'ambiguous',
        {
          transcript,
          candidates,
        },
      );
      return {
        state: recovered.state,
        event: {
          kind: 'ambiguous',
          candidates: candidates.map(labelOf),
          action: recovered.action,
        },
      };
    }
    case 'unclear':
      return notUnderstood(interpretation.message ?? 'Please say the answer again.');
    case 'unmatched': {
      const matched = interpretation.matched.filter((value) =>
        asked.options.some((option) => option.value === value),
      );
      const kept =
        asked.question.type === 'multi_choice'
          ? { ...state, pending: null, partial: matched }
          : { ...state, pending: null };
      const recovered = recover(context, kept, decisionQuestion(asked), 'no_match', {
        transcript,
        unmatched: interpretation.unmatched,
      });
      return {
        state: recovered.state,
        event: {
          kind: 'unmatched',
          unmatched: interpretation.unmatched,
          matched: matched.map(labelOf),
          action: recovered.action,
        },
      };
    }
  }
}

/**
 * Records a failed speech capture for the current question and decides how to continue
 * (voice again, the full option list, manual input, or another language). Answers are
 * never changed.
 */
export function recordCaptureFailure(
  context: ConversationContext,
  state: ConversationState,
  failure: CaptureFailure,
): ConversationStep {
  const asked = currentQuestion(context, state);
  if (asked === null) return { state, event: { kind: 'nothing_to_confirm' } };
  const recovered = recover(context, state, decisionQuestion(asked), failure);
  return {
    state: recovered.state,
    event: {
      kind: 'capture_failed',
      failure,
      action: recovered.action,
      message: captureFailureMessage(
        failure,
        recovered.action === 'open_selector' && !hasSelector(decisionQuestion(asked))
          ? 'manual_input'
          : recovered.action,
      ),
    },
  };
}

/** Opens the current question's full approved option list (or manual input) on request. */
export function openSelector(
  context: ConversationContext,
  state: ConversationState,
): ConversationStep {
  const asked = currentQuestion(context, state);
  if (asked === null) return { state, event: { kind: 'nothing_to_confirm' } };
  return {
    state: {
      ...state,
      fallback: {
        mode: hasSelector(decisionQuestion(asked)) ? 'selector' : 'manual',
        reason: 'requested',
        transcript: state.fallback?.transcript ?? null,
        unmatched: state.fallback?.unmatched ?? [],
        candidates: state.fallback?.candidates ?? [],
      },
    },
    event: { kind: 'selector_opened' },
  };
}

/**
 * Closes the option list without choosing. The question stays unanswered; options
 * already recognised for a multi-choice question are kept.
 */
export function closeSelector(state: ConversationState): ConversationStep {
  return { state: { ...state, fallback: null }, event: { kind: 'selector_closed' } };
}

/**
 * Moves on to the next question that still needs the user, in questionnaire order,
 * after re-applying the branching rules to the (possibly changed) answers. Questions
 * already answered are not asked again.
 */
function advance(
  context: ConversationContext,
  state: ConversationState,
  response: ResponseAnswers,
  skipped = state.skipped,
): ConversationState {
  const synced = sync(context, response);
  const steps = listSteps(context.definition, synced);
  const open = openSteps(context, synced, skipped);
  const position = steps.findIndex((step) => sameCursor(step, state.cursor));
  const isOpen = (step: Cursor) => open.some((candidate) => sameCursor(candidate, step));
  const next = steps.slice(position + 1).find(isOpen) ?? open[0] ?? null;
  return {
    response: synced,
    cursor: next,
    pending: null,
    partial: null,
    history: state.cursor === null ? state.history : [...state.history, state.cursor],
    skipped,
    paused: false,
    fallback: null,
    attempts: NO_ATTEMPTS,
  };
}

/** Saves the pending answer after a final validation, then moves to the next question that needs the user. */
export function confirm(context: ConversationContext, state: ConversationState): ConversationStep {
  const asked = currentQuestion(context, state);
  if (asked === null || state.pending === null)
    return { state, event: { kind: 'nothing_to_confirm' } };
  const checked = offer(context, state, asked, state.pending.value, 'recheck');
  if (checked.event.kind === 'invalid') return checked;
  const target =
    asked.instanceId === null
      ? { questionId: asked.question.id }
      : { questionId: asked.question.id, instanceId: asked.instanceId };
  const key = stepKey({ questionId: asked.question.id, instanceId: asked.instanceId });
  const next = advance(
    context,
    state,
    setAnswer(context.definition, state.response, target, state.pending.value),
    state.skipped.filter((skippedKey) => skippedKey !== key),
  );
  return { state: next, event: { kind: 'confirmed', next: next.cursor } };
}

/** Offers a value chosen on screen (tapped option, date picker, photo) for confirmation. */
export function propose(
  context: ConversationContext,
  state: ConversationState,
  value: AnswerValue | null,
): ConversationStep {
  const asked = currentQuestion(context, state);
  if (asked === null) return { state, event: { kind: 'nothing_to_confirm' } };
  if (value === null || isEmptyAnswer(value))
    return { state: { ...state, pending: null }, event: { kind: 'changed' } };
  return offer(context, state, asked, value, 'pick');
}

/**
 * Rejects the pending answer so the question can be answered again. An open option
 * list stays open, so the same input method is offered again.
 */
export function changeAnswer(state: ConversationState): ConversationStep {
  return { state: { ...state, pending: null, partial: null }, event: { kind: 'changed' } };
}

/** Returns to the previously answered question, keeping its answer until a new one is confirmed. */
export function goBack(state: ConversationState): ConversationStep {
  const previous = state.history.at(-1);
  if (previous === undefined)
    return { state: { ...state, pending: null, partial: null }, event: { kind: 'went_back' } };
  return {
    state: {
      ...state,
      cursor: previous,
      pending: null,
      partial: null,
      fallback: null,
      attempts: NO_ATTEMPTS,
      history: state.history.slice(0, -1),
    },
    event: { kind: 'went_back' },
  };
}

/** Jumps to a question, e.g. from the final review to correct it. */
export function goTo(state: ConversationState, cursor: Cursor): ConversationState {
  return {
    ...state,
    cursor,
    pending: null,
    partial: null,
    paused: false,
    fallback: null,
    attempts: NO_ATTEMPTS,
    history: state.cursor === null ? state.history : [...state.history, state.cursor],
  };
}

/**
 * Household member records beyond what the count question allows, e.g. after Q10 is
 * changed from Yes to No, or Q11 is lowered. They are never removed automatically.
 */
export function surplusInstances(
  context: ConversationContext,
  response: ResponseAnswers,
): readonly string[] {
  const expected = expectedInstanceCount(
    context.definition,
    response,
    countApplies(context.definition, response),
  );
  if (expected === null || response.instances.length <= expected) return [];
  return response.instances.map((instance) => instance.id);
}

/**
 * Removes one household member record on the user's explicit request. Allowed only
 * while there are more records than the count question allows.
 */
export function removePerson(
  context: ConversationContext,
  state: ConversationState,
  instanceId: string,
): ConversationStep {
  if (!surplusInstances(context, state.response).includes(instanceId)) {
    return {
      state,
      event: {
        kind: 'invalid',
        message: 'This record cannot be removed: the household answers still include it.',
      },
    };
  }
  const response = removeInstance(state.response, instanceId);
  const kept = (cursor: Cursor) => cursor.instanceId !== instanceId;
  const base: ConversationState = {
    ...state,
    cursor: null,
    history: state.history.filter(kept),
    skipped: state.skipped.filter((key) => !key.startsWith(`${instanceId}/`)),
  };
  const next = advance(context, base, response);
  return { state: next, event: { kind: 'person_removed', instanceId } };
}

/** Skips an optional question. Required questions cannot be skipped. */
export function skip(context: ConversationContext, state: ConversationState): ConversationStep {
  const asked = currentQuestion(context, state);
  if (asked === null || state.cursor === null)
    return { state, event: { kind: 'nothing_to_confirm' } };
  if (asked.question.required === true) {
    return {
      state,
      event: { kind: 'invalid', message: 'This question is required, so it cannot be skipped.' },
    };
  }
  const next = advance(context, state, state.response, [...state.skipped, stepKey(state.cursor)]);
  return { state: next, event: { kind: 'skipped', next: next.cursor } };
}

export type ConversationCommand =
  'confirm' | 'change' | 'back' | 'repeat' | 'skip' | 'stop' | 'resume';

/** Command phrases in English and Kannada. Kannada phrases need review by a Kannada speaker. */
const commands: readonly (readonly [ConversationCommand, readonly string[]])[] = [
  ['back', ['go back', 'back', 'previous', 'ಹಿಂದೆ', 'ಹಿಂದಕ್ಕೆ']],
  ['repeat', ['repeat', 'repeat the question', 'say again', 'again', 'ಮತ್ತೆ ಹೇಳಿ', 'ಮತ್ತೊಮ್ಮೆ']],
  [
    'change',
    ['change answer', 'change my answer', 'change', 'correct that', 'wrong', 'ಬದಲಾಯಿಸಿ', 'ತಪ್ಪು'],
  ],
  ['skip', ['skip', 'ಬಿಟ್ಟುಬಿಡಿ']],
  ['stop', ['stop', 'pause', 'stop the conversation', 'ನಿಲ್ಲಿಸಿ']],
  ['resume', ['resume', 'continue', 'ಮುಂದುವರಿಸಿ']],
  ['confirm', ['yes', 'confirm', 'correct', 'ok', 'okay', 'right', 'ಹೌದು', 'ಸರಿ']],
];

/**
 * Recognises a conversation command. "yes"/"no" only confirm or reject while an answer
 * is pending; otherwise they are answers (e.g. to a Yes/No question).
 */
export function parseCommand(utterance: string, pending: boolean): ConversationCommand | null {
  const text = normalizeSpeech(utterance);
  for (const [command, phrases] of commands) {
    if (!phrases.some((phrase) => normalizeSpeech(phrase) === text)) continue;
    if (command === 'confirm' && !pending) return null;
    return command;
  }
  if (pending && ['no', 'ಇಲ್ಲ'].includes(text)) return 'change';
  return null;
}

/** Runs a recognised command. */
export function runCommand(
  context: ConversationContext,
  state: ConversationState,
  command: ConversationCommand,
): ConversationStep {
  switch (command) {
    case 'confirm':
      return confirm(context, state);
    case 'change':
      return changeAnswer(state);
    case 'back':
      return goBack(state);
    case 'repeat':
      return { state, event: { kind: 'repeat' } };
    case 'skip':
      return skip(context, state);
    case 'stop':
      return { state: { ...state, paused: true }, event: { kind: 'paused' } };
    case 'resume':
      return { state: { ...state, paused: false }, event: { kind: 'resumed' } };
  }
}

/**
 * Handles one utterance (spoken or typed): a command, or else an answer to the current
 * question, understood by `understanding` (rule-based by default) and then validated.
 * Any input while paused resumes the conversation.
 */
export async function respond(
  context: ConversationContext,
  state: ConversationState,
  utterance: string,
  understanding: AnswerUnderstanding = ruleBasedUnderstanding,
): Promise<ConversationStep> {
  // Any input ends a run of consecutive capture failures.
  const heard =
    state.attempts.capture === 0
      ? state
      : { ...state, attempts: { ...state.attempts, capture: 0 } };
  const command = parseCommand(utterance, state.pending !== null);
  if (command !== null) return runCommand(context, heard, command);
  const active = heard.paused ? { ...heard, paused: false } : heard;
  const request = understandingRequest(context, active, utterance);
  if (request === null) return { state: active, event: { kind: 'nothing_to_confirm' } };
  let interpretation: Interpretation;
  try {
    interpretation = await understanding.understand(request);
  } catch {
    // A failing AI provider must not block the survey: fall back to the rules.
    interpretation = interpretAnswer(request);
  }
  if (
    understanding !== ruleBasedUnderstanding &&
    interpretation.status !== 'understood' &&
    interpretation.status !== 'not_spoken'
  ) {
    // Reprocess the same transcript with the deterministic rules before asking the user
    // to speak again. The result still has to be validated and confirmed.
    const rules = interpretAnswer(request);
    if (rules.status === 'understood') interpretation = rules;
  }
  return applyInterpretation(context, active, interpretation);
}

// ---------------------------------------------------------------------------
// Saving and restoring a conversation

/**
 * Where a conversation stands, saved next to its confirmed answers so it resumes at the
 * same point after the app is closed. A pending (unconfirmed) answer is not saved: it is
 * asked for again.
 */
export interface SavedConversation {
  readonly format: 1;
  readonly cursor: Cursor | null;
  readonly history: readonly Cursor[];
  readonly skipped: readonly string[];
  readonly partial: readonly string[] | null;
  readonly fallback: FallbackState | null;
  readonly attempts: Attempts;
  readonly paused: boolean;
}

export function saveConversation(state: ConversationState): SavedConversation {
  return {
    format: 1,
    cursor: state.cursor,
    history: state.history,
    skipped: state.skipped,
    partial: state.partial,
    fallback: state.fallback,
    attempts: state.attempts,
    paused: state.paused,
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');
const isCount = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0;

function asCursor(value: unknown): Cursor | null {
  if (!isRecord(value) || typeof value.questionId !== 'string') return null;
  if (value.instanceId !== null && typeof value.instanceId !== 'string') return null;
  return { questionId: value.questionId, instanceId: value.instanceId };
}

function asFallback(value: unknown): FallbackState | null {
  if (!isRecord(value) || (value.mode !== 'selector' && value.mode !== 'manual')) return null;
  if (typeof value.reason !== 'string') return null;
  if (!isStringList(value.unmatched) || !isStringList(value.candidates)) return null;
  return {
    mode: value.mode,
    reason: value.reason as FallbackState['reason'],
    transcript: typeof value.transcript === 'string' ? value.transcript : null,
    unmatched: value.unmatched,
    candidates: value.candidates,
  };
}

/**
 * Resumes a conversation from its confirmed answers and saved position. Anything in the
 * saved position that no longer fits the answers (a question that does not apply, an
 * unknown record) is dropped, and the conversation starts at the first open question
 * instead. Answers are never changed by restoring.
 */
export function restoreConversation(
  context: ConversationContext,
  response: ResponseAnswers,
  saved: unknown,
): ConversationState {
  const fresh = startConversation(context, response);
  if (!isRecord(saved) || saved.format !== 1) return fresh;
  const steps = listSteps(context.definition, fresh.response);
  const exists = (cursor: Cursor | null): cursor is Cursor =>
    cursor !== null && steps.some((step) => sameCursor(step, cursor));
  const cursor = asCursor(saved.cursor);
  if (!exists(cursor)) return fresh;
  const history = Array.isArray(saved.history) ? saved.history.map(asCursor).filter(exists) : [];
  const attempts = isRecord(saved.attempts) ? saved.attempts : {};
  return {
    ...fresh,
    cursor,
    history,
    skipped: isStringList(saved.skipped) ? saved.skipped : [],
    partial: isStringList(saved.partial) ? saved.partial : null,
    fallback: asFallback(saved.fallback),
    attempts: {
      capture: isCount(attempts.capture) ? (attempts.capture as number) : 0,
      understanding: isCount(attempts.understanding) ? (attempts.understanding as number) : 0,
      validation: isCount(attempts.validation) ? (attempts.validation as number) : 0,
    },
    paused: saved.paused === true,
  };
}
