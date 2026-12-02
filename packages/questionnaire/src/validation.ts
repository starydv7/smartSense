import { expectedInstanceCount, isEmptyAnswer, matchesAnswerType } from './answers';
import { computeVisibility, type Visibility } from './conditions';
import {
  type Answers,
  type AnswerValue,
  isChoiceQuestion,
  type JsonValue,
  type OptionCatalogs,
  type PhotoAnswer,
  type Question,
  type QuestionnaireDefinition,
  resolveOptions,
  type ResponseAnswers,
  type Section,
  type ValidationCode,
} from './definition';

export interface AnswerError {
  readonly questionId: string;
  readonly sectionId: string;
  /** Set for questions in repeatable sections. */
  readonly instanceId: string | null;
  readonly code: ValidationCode;
  readonly message: string;
}

export interface CustomValidatorContext {
  readonly question: Question;
  /** Applicable answers in scope: the shared answers, plus the instance's own for repeatable questions. */
  readonly answers: Answers;
}

/**
 * Application-supplied rule, referenced from definitions by name. Returns an error
 * message, or `null` when valid. Runs only for non-empty answers that passed the
 * built-in rules. Use it for checks a definition explicitly needs that the built-in
 * rules cannot express (e.g. "not after the current year").
 */
export type CustomValidator = (
  value: AnswerValue,
  params: JsonValue | undefined,
  context: CustomValidatorContext,
) => string | null;

export type ValidatorRegistry = Readonly<Record<string, CustomValidator>>;

export interface ValidationOptions {
  readonly validators?: ValidatorRegistry;
  /** Master lists for questions whose options come from a catalog. */
  readonly catalogs?: OptionCatalogs;
}

export interface ValidationResult {
  readonly valid: boolean;
  /** At most one error per question and instance, in display order. */
  readonly errors: readonly AnswerError[];
}

/** Error for one question (in one instance, for repeatable questions), if any. */
export function findError(
  result: ValidationResult,
  questionId: string,
  instanceId?: string,
): AnswerError | undefined {
  return result.errors.find(
    (error) => error.questionId === questionId && error.instanceId === (instanceId ?? null),
  );
}

const datePattern = /^(\d{4})-(\d{2})-(\d{2})$/;
const charsets = { digits: /^[0-9]*$/, alphanumeric: /^[A-Za-z0-9]*$/ } as const;

/** True for a real calendar date written as `YYYY-MM-DD`. */
export function isValidDate(value: string): boolean {
  const match = datePattern.exec(value);
  if (match === null) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

const prop = (question: Question, key: string) =>
  key in question ? String((question as unknown as Record<string, unknown>)[key]) : '';

const defaults: Readonly<Record<ValidationCode, (q: Question) => string>> = {
  required: () => 'This question is required.',
  type: () => 'This answer has an unexpected format.',
  pattern: (q) =>
    prop(q, 'charset') === 'digits' ? 'Use digits only.' : 'Use letters and digits only.',
  min_length: (q) => `Enter at least ${prop(q, 'minLength')} characters.`,
  max_length: (q) => `Enter no more than ${prop(q, 'maxLength')} characters.`,
  min: (q) => `Enter a value of at least ${prop(q, 'min')}.`,
  max: (q) => `Enter a value of no more than ${prop(q, 'max')}.`,
  integer: () => 'Enter a whole number.',
  date: () => 'Enter a real date as YYYY-MM-DD.',
  min_date: (q) => `Enter a date on or after ${prop(q, 'minDate')}.`,
  max_date: (q) => `Enter a date on or before ${prop(q, 'maxDate')}.`,
  option: () => 'Choose one of the listed options.',
  min_selected: (q) => `Choose at least ${prop(q, 'minSelected')} options.`,
  max_selected: (q) => `Choose no more than ${prop(q, 'maxSelected')} options.`,
  unreviewed: () => 'Check the text read from the photo and confirm it.',
  instance_count: () => 'The number of records does not match this answer.',
  custom: () => 'This answer is not valid.',
};

function messageFor(question: Question, code: ValidationCode): string {
  return question.messages?.[code] ?? defaults[code](question);
}

/** The first built-in rule `value` breaks, or `null`. */
function firstViolation(
  question: Question,
  value: AnswerValue,
  answersInScope: Answers,
  catalogs: OptionCatalogs | undefined,
): ValidationCode | null {
  if (!matchesAnswerType(question.type, value)) {
    return question.type === 'number' && typeof value === 'number' ? 'integer' : 'type';
  }
  switch (question.type) {
    case 'text': {
      const text = (value as string).trim();
      if (question.charset !== undefined && !charsets[question.charset].test(text))
        return 'pattern';
      if (question.minLength !== undefined && text.length < question.minLength) return 'min_length';
      if (question.maxLength !== undefined && text.length > question.maxLength) return 'max_length';
      return null;
    }
    case 'number': {
      const number = value as number;
      if (question.min !== undefined && number < question.min) return 'min';
      if (question.max !== undefined && number > question.max) return 'max';
      return null;
    }
    case 'date': {
      const date = value as string;
      if (!isValidDate(date)) return 'date';
      if (question.minDate !== undefined && date < question.minDate) return 'min_date';
      if (question.maxDate !== undefined && date > question.maxDate) return 'max_date';
      return null;
    }
    case 'single_choice':
    case 'multi_choice': {
      const options = resolveOptions(question, answersInScope, catalogs);
      // No list available (master data not loaded yet): the answer is free text, as said.
      const freeText = options.length === 0;
      const known = (item: string) =>
        freeText ? item.trim() !== '' : options.some((option) => option.value === item);
      if (question.type === 'single_choice') return known(value as string) ? null : 'option';
      const selected = value as readonly string[];
      if (new Set(selected).size !== selected.length || !selected.every(known)) return 'option';
      if (question.minSelected !== undefined && selected.length < question.minSelected)
        return 'min_selected';
      if (question.maxSelected !== undefined && selected.length > question.maxSelected)
        return 'max_selected';
      return null;
    }
    case 'photo':
      return question.requireReview === true && !(value as PhotoAnswer).reviewed
        ? 'unreviewed'
        : null;
    case 'yes_no':
      return null;
  }
}

/**
 * Validates one answer. Empty answers fail only `required`; other rules apply to
 * non-empty answers. Missing or throwing custom validators produce a generic error,
 * so an unchecked answer never passes silently.
 */
export function validateAnswer(
  question: Question,
  location: { readonly sectionId: string; readonly instanceId: string | null },
  value: AnswerValue | undefined,
  answersInScope: Answers,
  { validators = {}, catalogs }: ValidationOptions = {},
): AnswerError | null {
  const error = (code: ValidationCode, message = messageFor(question, code)): AnswerError => ({
    questionId: question.id,
    ...location,
    code,
    message,
  });

  if (value === undefined || isEmptyAnswer(value))
    return question.required === true ? error('required') : null;
  const violation = firstViolation(question, value, answersInScope, catalogs);
  if (violation !== null) return error(violation);

  for (const rule of question.customRules ?? []) {
    const validator = validators[rule.name];
    let message: string | null;
    try {
      message =
        validator === undefined
          ? defaults.custom(question)
          : validator(value, rule.params, { question, answers: answersInScope });
    } catch {
      message = defaults.custom(question);
    }
    if (message !== null)
      return error('custom', rule.message ?? question.messages?.custom ?? message);
  }
  return null;
}

function applicableAnswers(
  answers: Answers,
  applicable: ReadonlySet<string>,
  into: Record<string, AnswerValue> = {},
) {
  for (const [id, value] of Object.entries(answers)) if (applicable.has(id)) into[id] = value;
  return into;
}

function validateSections(
  sections: readonly Section[],
  answers: Answers,
  applicable: ReadonlySet<string>,
  inScope: Answers,
  instanceId: string | null,
  options: ValidationOptions,
  errors: AnswerError[],
) {
  for (const section of sections) {
    for (const question of section.questions) {
      if (!applicable.has(question.id)) continue;
      const error = validateAnswer(
        question,
        { sectionId: section.id, instanceId },
        answers[question.id],
        inScope,
        options,
      );
      if (error !== null) errors.push(error);
    }
  }
}

/** A page of the questionnaire: one section, for one instance when repeatable. */
export interface PageRef {
  readonly sectionId: string;
  readonly instanceId: string | null;
}

/** Reports a mismatch between the count question and the number of instances. */
function countError(
  definition: QuestionnaireDefinition,
  response: ResponseAnswers,
  visibility: Visibility,
  errors: readonly AnswerError[],
): AnswerError | null {
  const id = definition.repeat?.countQuestionId;
  if (id === undefined || errors.some((error) => error.questionId === id)) return null;
  const expected = expectedInstanceCount(definition, response, visibility.shared.has(id));
  const actual = response.instances.length;
  if (expected === null || expected === actual) return null;
  const section = definition.sections.find((candidate) =>
    candidate.questions.some((q) => q.id === id),
  );
  const label = definition.repeat?.itemLabel.toLowerCase() ?? 'record';
  return {
    questionId: id,
    sectionId: section?.id ?? '',
    instanceId: null,
    code: 'instance_count',
    message:
      actual > expected
        ? `This answer means ${expected} ${label} record(s), but ${actual} exist. Remove ${actual - expected} or change the answer; nothing is deleted automatically.`
        : `This answer means ${expected} ${label} record(s), but only ${actual} exist.`,
  };
}

/**
 * Validates applicable questions: shared ones once and repeatable ones for every
 * instance. Questions that do not apply are skipped, whatever their stored answer.
 * Pass `only` to validate a single page.
 */
export function validateQuestionnaire(
  definition: QuestionnaireDefinition,
  response: ResponseAnswers,
  options: ValidationOptions = {},
  visibility: Visibility = computeVisibility(definition, response),
  only?: PageRef,
): ValidationResult {
  const errors: AnswerError[] = [];
  const pick = (sections: readonly Section[], instanceId: string | null) =>
    only === undefined
      ? sections
      : only.instanceId === instanceId
        ? sections.filter((section) => section.id === only.sectionId)
        : [];

  const sharedInScope = applicableAnswers(response.shared, visibility.shared);
  const shared = definition.sections.filter((section) => section.repeatable !== true);
  const repeated = definition.sections.filter((section) => section.repeatable === true);
  validateSections(
    pick(shared, null),
    response.shared,
    visibility.shared,
    sharedInScope,
    null,
    options,
    errors,
  );

  const count = countError(definition, response, visibility, errors);
  if (count !== null && (only === undefined || only.sectionId === count.sectionId)) {
    const at = errors.findIndex((error) => error.sectionId !== count.sectionId);
    errors.splice(at === -1 ? errors.length : at, 0, count);
  }

  for (const instance of response.instances) {
    const applicable = visibility.instances.get(instance.id) ?? new Set<string>();
    const inScope = applicableAnswers(instance.answers, applicable, { ...sharedInScope });
    validateSections(
      pick(repeated, instance.id),
      instance.answers,
      applicable,
      inScope,
      instance.id,
      options,
      errors,
    );
  }
  return { valid: errors.length === 0, errors };
}

/** True when `question` is a choice question whose options cannot be shown (catalog missing). */
export function hasNoOptions(
  question: Question,
  answersInScope: Answers,
  catalogs?: OptionCatalogs,
): boolean {
  return (
    isChoiceQuestion(question) && resolveOptions(question, answersInScope, catalogs).length === 0
  );
}
