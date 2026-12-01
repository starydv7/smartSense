import { isEmptyAnswer, setAnswer, syncInstances } from './answers';
import { computeVisibility, isApplicable, type Visibility } from './conditions';
import {
  type Answers,
  type AnswerValue,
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
import { matchOptions, normalizeSpeech, parseSpokenNumber, parseYesNo, stripPrefixes, toCode } from './language';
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
}

/** An interpreted answer waiting for the user to confirm it. */
export interface PendingAnswer {
  readonly value: AnswerValue;
  /** How the answer is read back, e.g. "Fever (>38.3°C or >101°F) / ಜ್ವರ". */
  readonly display: string;
}

export interface ConversationState {
  readonly response: ResponseAnswers;
  /** The question being asked, or `null` when every question has been gone through. */
  readonly cursor: Cursor | null;
  readonly pending: PendingAnswer | null;
  /** Multi-choice options already recognised while unmatched words are asked again. */
  readonly partial: readonly string[] | null;
  /** Questions confirmed so far, for "go back". */
  readonly history: readonly Cursor[];
}

export type ConversationEvent =
  /** The answer was understood and is waiting for confirmation. */
  | { readonly kind: 'interpreted'; readonly display: string }
  /** Some or all words matched no option; they must be said again. Nothing was dropped. */
  | { readonly kind: 'unmatched'; readonly unmatched: readonly string[]; readonly matched: readonly string[] }
  /** The answer could mean several options. */
  | { readonly kind: 'ambiguous'; readonly candidates: readonly string[] }
  | { readonly kind: 'invalid'; readonly message: string }
  /** This question takes no spoken answer (date picker, photo); use the on-screen control. */
  | { readonly kind: 'not_spoken' }
  | { readonly kind: 'confirmed'; readonly next: Cursor | null }
  | { readonly kind: 'skipped'; readonly next: Cursor | null }
  | { readonly kind: 'changed' }
  | { readonly kind: 'went_back' }
  | { readonly kind: 'nothing_to_confirm' };

export interface ConversationStep {
  readonly state: ConversationState;
  readonly event: ConversationEvent;
}

const confirmWords = new Set(['yes', 'confirm', 'correct', 'ok', 'okay', 'ಹೌದು']);
const changeWords = new Set(['change answer', 'change', 'no', 'ಇಲ್ಲ']);
const backWords = new Set(['go back', 'back', 'previous']);
const skipWords = new Set(['skip']);

/** Every question that currently applies, in the order it is asked: shared first, then each instance. */
export function listSteps(definition: QuestionnaireDefinition, response: ResponseAnswers, visibility?: Visibility): Cursor[] {
  const applicable = visibility ?? computeVisibility(definition, response);
  const steps: Cursor[] = [];
  const walk = (sections: readonly Section[], instanceId: string | null) => {
    for (const section of sections) {
      for (const question of section.questions) {
        if (isApplicable(applicable, question.id, instanceId ?? undefined)) steps.push({ questionId: question.id, instanceId });
      }
    }
  };
  walk(definition.sections.filter((section) => section.repeatable !== true), null);
  for (const instance of response.instances) {
    walk(definition.sections.filter((section) => section.repeatable === true), instance.id);
  }
  return steps;
}

const sameCursor = (a: Cursor | null, b: Cursor | null) =>
  a !== null && b !== null && a.questionId === b.questionId && a.instanceId === b.instanceId;

/** Applicable answers a question can see: the shared ones, plus its own instance's. */
function scopeAnswers(definition: QuestionnaireDefinition, response: ResponseAnswers, instanceId: string | null): Answers {
  const visibility = computeVisibility(definition, response);
  const answers: Record<string, AnswerValue> = {};
  for (const [id, value] of Object.entries(response.shared)) if (visibility.shared.has(id)) answers[id] = value;
  if (instanceId !== null) {
    const own = response.instances.find((instance) => instance.id === instanceId)?.answers ?? {};
    for (const [id, value] of Object.entries(own)) if (isApplicable(visibility, id, instanceId)) answers[id] = value;
  }
  return answers;
}

export interface AskedQuestion {
  readonly question: Question;
  readonly section: Section;
  readonly instanceId: string | null;
  /** Options that currently apply, for choice questions. */
  readonly options: ReturnType<typeof resolveOptions>;
  readonly answer: AnswerValue | undefined;
}

/** Details of the question at the cursor. */
export function currentQuestion(context: ConversationContext, state: ConversationState): AskedQuestion | null {
  if (state.cursor === null) return null;
  const location = indexQuestions(context.definition).get(state.cursor.questionId);
  if (location === undefined) return null;
  const scope = scopeAnswers(context.definition, state.response, state.cursor.instanceId);
  const own =
    state.cursor.instanceId === null
      ? state.response.shared
      : (state.response.instances.find((instance) => instance.id === state.cursor?.instanceId)?.answers ?? {});
  return {
    question: location.question,
    section: location.section,
    instanceId: state.cursor.instanceId,
    options: isChoiceQuestion(location.question) ? resolveOptions(location.question, scope, context.catalogs) : [],
    answer: own[location.question.id],
  };
}

/**
 * Starts (or resumes) at the first applicable question that still needs an answer:
 * required and unanswered, or invalid. Returns a finished state when there is none.
 */
export function startConversation(context: ConversationContext, response: ResponseAnswers): ConversationState {
  const synced = syncInstances(context.definition, response, countApplies(context.definition, response), context.generateInstanceId);
  const validation = validateQuestionnaire(context.definition, synced, { ...options(context) });
  const first = listSteps(context.definition, synced).find((step) =>
    validation.errors.some((error) => error.questionId === step.questionId && error.instanceId === step.instanceId),
  );
  return { response: synced, cursor: first ?? null, pending: null, partial: null, history: [] };
}

function options(context: ConversationContext) {
  return {
    ...(context.validators === undefined ? {} : { validators: context.validators }),
    ...(context.catalogs === undefined ? {} : { catalogs: context.catalogs }),
  };
}

function countApplies(definition: QuestionnaireDefinition, response: ResponseAnswers): boolean {
  const id = definition.repeat?.countQuestionId;
  return id !== undefined && computeVisibility(definition, response).shared.has(id);
}

function describe(context: ConversationContext, asked: AskedQuestion, value: AnswerValue): string {
  const { question, options: available } = asked;
  const labels = context.definition.yesNoLabels ?? DEFAULT_YES_NO_LABELS;
  const option = (item: string) => {
    const found = available.find((candidate) => candidate.value === item);
    return found === undefined ? item : displayLabel(found);
  };
  if (question.type === 'yes_no') return displayLabel(value === true ? labels.yes : labels.no);
  if (Array.isArray(value)) return value.map(option).join(', ');
  if (question.type === 'single_choice' && typeof value === 'string') return option(value);
  if (typeof value === 'object') return 'Photo attached';
  return String(value);
}

/** Checks a candidate answer with the full validation rules before it is offered for confirmation. */
function offer(context: ConversationContext, state: ConversationState, asked: AskedQuestion, value: AnswerValue): ConversationStep {
  const scope = scopeAnswers(context.definition, state.response, asked.instanceId);
  const error = validateAnswer(
    asked.question,
    { sectionId: asked.section.id, instanceId: asked.instanceId },
    value,
    { ...scope, [asked.question.id]: value },
    options(context),
  );
  if (error !== null) return { state: { ...state, pending: null }, event: { kind: 'invalid', message: error.message } };
  const display = describe(context, asked, value);
  return { state: { ...state, pending: { value, display }, partial: null }, event: { kind: 'interpreted', display } };
}

function interpret(context: ConversationContext, state: ConversationState, asked: AskedQuestion, utterance: string): ConversationStep {
  const { question } = asked;
  const labelOf = (value: string) => {
    const found = asked.options.find((option) => option.value === value);
    return found === undefined ? value : displayLabel(found);
  };
  switch (question.type) {
    case 'date':
    case 'photo':
      return { state, event: { kind: 'not_spoken' } };
    case 'text': {
      const spoken = question.spokenInput;
      const value =
        question.charset !== undefined
          ? toCode(utterance, spoken?.kannadaLetters === true)
          : stripPrefixes(utterance, spoken?.stripPrefixes ?? []);
      return value === '' ? { state, event: { kind: 'invalid', message: 'Please say the answer.' } } : offer(context, state, asked, value);
    }
    case 'number': {
      const value = parseSpokenNumber(utterance, question.spokenInput?.kannadaNumberWords === true);
      return value === null
        ? { state, event: { kind: 'invalid', message: 'Please say a whole number.' } }
        : offer(context, state, asked, value);
    }
    case 'yes_no': {
      const labels = context.definition.yesNoLabels ?? DEFAULT_YES_NO_LABELS;
      const list = (label: { label: string; labelKn?: string }) => [label.label, ...(label.labelKn === undefined ? [] : [label.labelKn])];
      const value = parseYesNo(utterance, { yes: list(labels.yes), no: list(labels.no) });
      return value === null
        ? { state, event: { kind: 'unmatched', unmatched: [utterance.trim()], matched: [] } }
        : offer(context, state, asked, value);
    }
    case 'single_choice': {
      const { matched, unmatched } = matchOptions(asked.options, utterance);
      if (matched.length === 1 && matched[0] !== undefined) return offer(context, state, asked, matched[0]);
      if (matched.length > 1) return { state, event: { kind: 'ambiguous', candidates: matched.map(labelOf) } };
      return { state, event: { kind: 'unmatched', unmatched: unmatched.length > 0 ? unmatched : [utterance.trim()], matched: [] } };
    }
    case 'multi_choice': {
      const { matched, unmatched } = matchOptions(asked.options, utterance);
      const combined = [...new Set([...(state.partial ?? []), ...matched])];
      if (unmatched.length > 0) {
        return {
          state: { ...state, pending: null, partial: combined },
          event: { kind: 'unmatched', unmatched, matched: combined.map(labelOf) },
        };
      }
      if (combined.length === 0) return { state, event: { kind: 'unmatched', unmatched: [utterance.trim()], matched: [] } };
      return offer(context, state, asked, combined);
    }
  }
}

/** Moves past the current question to the next one that applies in the (possibly changed) flow. */
function advance(context: ConversationContext, state: ConversationState, response: ResponseAnswers): ConversationState {
  const current = state.cursor;
  const synced = syncInstances(context.definition, response, countApplies(context.definition, response), context.generateInstanceId);
  const steps = listSteps(context.definition, synced);
  const position = steps.findIndex((step) => sameCursor(step, current));
  const next = position === -1 ? (steps[0] ?? null) : (steps[position + 1] ?? null);
  return {
    response: synced,
    cursor: next,
    pending: null,
    partial: null,
    history: current === null ? state.history : [...state.history, current],
  };
}

/** Saves the pending answer after a final validation, then moves to the next applicable question. */
export function confirm(context: ConversationContext, state: ConversationState): ConversationStep {
  const asked = currentQuestion(context, state);
  if (asked === null || state.pending === null) return { state, event: { kind: 'nothing_to_confirm' } };
  const checked = offer(context, state, asked, state.pending.value);
  if (checked.event.kind === 'invalid') return checked;
  const target = asked.instanceId === null ? { questionId: asked.question.id } : { questionId: asked.question.id, instanceId: asked.instanceId };
  const next = advance(context, state, setAnswer(context.definition, state.response, target, state.pending.value));
  return { state: next, event: { kind: 'confirmed', next: next.cursor } };
}

/** Offers a value chosen on screen (tapped option, date picker, photo) for confirmation. */
export function propose(context: ConversationContext, state: ConversationState, value: AnswerValue | null): ConversationStep {
  const asked = currentQuestion(context, state);
  if (asked === null) return { state, event: { kind: 'nothing_to_confirm' } };
  if (value === null || isEmptyAnswer(value)) return { state: { ...state, pending: null }, event: { kind: 'changed' } };
  return offer(context, state, asked, value);
}

/** Discards the pending answer so the question can be answered again. */
export function changeAnswer(state: ConversationState): ConversationStep {
  return { state: { ...state, pending: null, partial: null }, event: { kind: 'changed' } };
}

/** Returns to the previously confirmed question. */
export function goBack(state: ConversationState): ConversationStep {
  const previous = state.history.at(-1);
  if (previous === undefined) return { state: { ...state, pending: null, partial: null }, event: { kind: 'went_back' } };
  return {
    state: { ...state, cursor: previous, pending: null, partial: null, history: state.history.slice(0, -1) },
    event: { kind: 'went_back' },
  };
}

/** Jumps to a question, e.g. from review to correct it. */
export function goTo(state: ConversationState, cursor: Cursor): ConversationState {
  return { ...state, cursor, pending: null, partial: null, history: state.cursor === null ? state.history : [...state.history, state.cursor] };
}

/**
 * Handles one spoken (or typed) utterance: "go back", confirmation or "change answer"
 * while an answer is pending, "skip" for optional questions, otherwise an answer to
 * the current question.
 */
export function hear(context: ConversationContext, state: ConversationState, utterance: string): ConversationStep {
  const text = normalizeSpeech(utterance);
  if (backWords.has(text)) return goBack(state);
  const asked = currentQuestion(context, state);
  if (asked === null) return { state, event: { kind: 'nothing_to_confirm' } };
  if (state.pending !== null) {
    if (confirmWords.has(text)) return confirm(context, state);
    if (changeWords.has(text)) return changeAnswer(state);
  }
  if (skipWords.has(text)) {
    if (asked.question.required === true) {
      return { state, event: { kind: 'invalid', message: 'This question is required and cannot be skipped.' } };
    }
    const next = advance(context, state, state.response);
    return { state: next, event: { kind: 'skipped', next: next.cursor } };
  }
  return interpret(context, state, asked, utterance);
}
