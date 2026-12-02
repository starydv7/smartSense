/** Version of the definition format itself (not of a questionnaire). */
export const DEFINITION_SCHEMA_VERSION = 1;

/**
 * Supported question types and their stored answer:
 * - `text`: string
 * - `number`: whole number
 * - `date`: string, `YYYY-MM-DD`
 * - `yes_no`: boolean
 * - `single_choice`: one option value (string)
 * - `multi_choice`: option values (string[])
 * - `photo`: {@link PhotoAnswer}
 */
export const QUESTION_TYPES = [
  'text',
  'number',
  'date',
  'yes_no',
  'single_choice',
  'multi_choice',
  'photo',
] as const;

export type QuestionType = (typeof QUESTION_TYPES)[number];

export type ScalarValue = string | number | boolean;

/**
 * An attached photo, kept as a file reference (not inline data) so drafts stay small.
 * Text recognised from it is a suggestion only until a person marks it `reviewed`.
 */
export interface PhotoAnswer {
  readonly kind: 'photo';
  /** Local file URI in the app's private storage. */
  readonly uri: string;
  readonly mimeType: string;
  /** Raw text recognised from the photo, or `null` when recognition has not run. */
  readonly recognizedText: string | null;
  /** Items (e.g. medicine names) taken from the text and corrected by the user. */
  readonly extractedItems: readonly string[];
  /** True once a person has checked `extractedItems`. */
  readonly reviewed: boolean;
}

export type AnswerValue = ScalarValue | readonly string[] | PhotoAnswer;

/** Answers of one scope keyed by question id. A missing key means "not answered". */
export type Answers = Readonly<Record<string, AnswerValue>>;

/** One record of the repeatable sections, e.g. one household member. */
export interface RepeatInstance {
  /** Unique and stable for the life of the response; used as the instance's code. */
  readonly id: string;
  readonly answers: Answers;
}

/**
 * All answers of a response. Questions in ordinary sections are answered once
 * (`shared`); questions in repeatable sections are answered separately for each
 * instance, so instances can never overwrite each other or the shared answers.
 */
export interface ResponseAnswers {
  readonly shared: Answers;
  readonly instances: readonly RepeatInstance[];
}

export type JsonValue =
  string | number | boolean | null | readonly JsonValue[] | { readonly [key: string]: JsonValue };

export type Metadata = Readonly<Record<string, string | number | boolean>>;

export type ValidationCode =
  | 'required'
  | 'type'
  | 'pattern'
  | 'min_length'
  | 'max_length'
  | 'min'
  | 'max'
  | 'integer'
  | 'date'
  | 'min_date'
  | 'max_date'
  | 'option'
  | 'min_selected'
  | 'max_selected'
  | 'unreviewed'
  | 'instance_count'
  | 'custom';

/**
 * Reference to a validator registered by the application, for rules the built-in
 * ones cannot express (including cross-question checks). Definitions contain only the
 * name and JSON parameters, never code.
 */
export interface CustomRule {
  readonly name: string;
  readonly params?: JsonValue;
  /** Message shown when the rule fails. Defaults to the validator's own message. */
  readonly message?: string;
}

/** A display label in English, with an optional Kannada translation. */
export interface BilingualLabel {
  readonly label: string;
  readonly labelKn?: string;
}

export interface ChoiceOption extends BilingualLabel {
  /** Stored and submitted value (English). Unique within the question. */
  readonly value: string;
  /** Code submitted alongside the value, e.g. an LGD code. */
  readonly code?: string;
  /** For catalog options filtered by another answer: the value that answer must have. */
  readonly parent?: string;
}

/** Option lists supplied by the application at run time (master lists), by name. */
export type OptionCatalogs = Readonly<Record<string, readonly ChoiceOption[]>>;

// ---------------------------------------------------------------------------
// Conditions

/**
 * Compares the answer to an earlier question. In a repeatable section, a condition
 * sees the same instance's answers and the shared answers. Answers of questions that
 * do not apply count as empty.
 */
export type AnswerCondition =
  | { readonly question: string; readonly op: 'equals' | 'not_equals'; readonly value: ScalarValue }
  | { readonly question: string; readonly op: 'is_empty' | 'not_empty' }
  | { readonly question: string; readonly op: 'gt' | 'gte' | 'lt' | 'lte'; readonly value: number }
  | {
      /** `multi_choice` membership. */
      readonly question: string;
      readonly op: 'includes' | 'excludes';
      readonly value: string;
    };

export type Condition =
  | { readonly all: readonly Condition[] }
  | { readonly any: readonly Condition[] }
  | { readonly not: Condition }
  | AnswerCondition;

export type ConditionOperator = AnswerCondition['op'];

// ---------------------------------------------------------------------------
// Questions

interface QuestionBase<T extends QuestionType, V extends AnswerValue> {
  /** Stable identifier, e.g. "Q12". Answers are stored under it. */
  readonly id: string;
  readonly type: T;
  readonly label: string;
  readonly labelKn?: string;
  readonly helpText?: string;
  readonly placeholder?: string;
  readonly required?: boolean;
  /** Applied when a response or repeat instance is created. */
  readonly defaultValue?: V;
  /** The question applies only while this condition holds. */
  readonly visibleWhen?: Condition;
  readonly customRules?: readonly CustomRule[];
  /** Overrides the default message for a validation code. */
  readonly messages?: Readonly<Partial<Record<ValidationCode, string>>>;
  /** Field name in the submission payload. Questions without one are not submitted. */
  readonly dbKey?: string;
  /** Submitted under `dbKey` when the question does not apply (e.g. `0`, `[]`, `"N/A"`). */
  readonly inapplicableValue?: JsonValue;
  /** `false` when the answer cannot be spoken (date pickers, photos). Defaults to `true`. */
  readonly voice?: boolean;
  readonly metadata?: Metadata;
}

export interface TextQuestion extends QuestionBase<'text', string> {
  readonly minLength?: number;
  readonly maxLength?: number;
  /** Restricts characters: `digits` (0-9) or `alphanumeric` (A-Z, a-z, 0-9). */
  readonly charset?: 'digits' | 'alphanumeric';
  readonly spokenInput?: {
    /** Converts Kannada names of English letters (e.g. "ಎ") to the letter ("A"). */
    readonly kannadaLetters?: boolean;
    /** Leading phrases removed from spoken answers, e.g. "my name is". */
    readonly stripPrefixes?: readonly string[];
  };
}

export interface NumberQuestion extends QuestionBase<'number', number> {
  readonly min?: number;
  readonly max?: number;
  /** `list` offers min..max as choices; `input` (default) is a number field. */
  readonly display?: 'input' | 'list';
  readonly spokenInput?: {
    /** Accepts Kannada number words (e.g. "ಇಪ್ಪತ್ತೈದು"). Kannada digits are always accepted. */
    readonly kannadaNumberWords?: boolean;
  };
}

export interface DateQuestion extends QuestionBase<'date', string> {
  /** Inclusive, `YYYY-MM-DD`. */
  readonly minDate?: string;
  readonly maxDate?: string;
}

export type YesNoQuestion = QuestionBase<'yes_no', boolean>;

interface ChoiceBase {
  /** Inline options. Exactly one of `options` and `catalog` must be set. */
  readonly options?: readonly ChoiceOption[];
  /** Options from an application-supplied master list. */
  readonly catalog?: {
    readonly name: string;
    /** Earlier `single_choice` question; only options whose `parent` equals its answer apply. */
    readonly filterBy?: string;
  };
  /** Shows a search box, for long lists. */
  readonly searchable?: boolean;
  /** Payload field for the selected option's `code` (e.g. an LGD code). */
  readonly codeKey?: string;
}

/** Rendered as a radio list for up to five options and a dropdown above that. */
export interface SingleChoiceQuestion extends QuestionBase<'single_choice', string>, ChoiceBase {}

export interface MultiChoiceQuestion
  extends QuestionBase<'multi_choice', readonly string[]>, ChoiceBase {
  readonly minSelected?: number;
  readonly maxSelected?: number;
}

export interface PhotoQuestion extends QuestionBase<'photo', PhotoAnswer> {
  /** Payload field for the image's MIME type. The image itself is sent base64 under `dbKey`. */
  readonly mimeTypeKey?: string;
  /** Requires a person to review text recognised from the photo before completion. */
  readonly requireReview?: boolean;
}

export type Question =
  | TextQuestion
  | NumberQuestion
  | DateQuestion
  | YesNoQuestion
  | SingleChoiceQuestion
  | MultiChoiceQuestion
  | PhotoQuestion;

export type ChoiceQuestion = SingleChoiceQuestion | MultiChoiceQuestion;

export interface Section {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  /**
   * Answered once per repeat instance (e.g. per household member) instead of once
   * per response. Repeatable sections must come after all other sections.
   */
  readonly repeatable?: boolean;
  /** Displayed in array order. */
  readonly questions: readonly Question[];
}

export interface RepeatSettings {
  /** Name of one instance, e.g. "Household member". */
  readonly itemLabel: string;
  /** A `text` question in a repeatable section whose answer names each instance. */
  readonly titleQuestionId?: string;
  /** A shared `number` question whose value is the required number of instances. */
  readonly countQuestionId?: string;
  /** Payload field carrying each instance's id. */
  readonly codeKey?: string;
}

/**
 * A questionnaire. `id` + `version` identify it permanently: once responses exist,
 * changing questions, options or rules requires a new `version`.
 */
export interface QuestionnaireDefinition {
  readonly schemaVersion: typeof DEFINITION_SCHEMA_VERSION;
  readonly id: string;
  /** Positive integer, increased for every published change. */
  readonly version: number;
  readonly title: string;
  readonly description?: string;
  /** `sections` (default) shows one section at a time; `single_page` shows all at once. */
  readonly layout?: 'sections' | 'single_page';
  /** Labels for every `yes_no` question. Defaults to "Yes" and "No". */
  readonly yesNoLabels?: { readonly yes: BilingualLabel; readonly no: BilingualLabel };
  /** Required when any section is repeatable. */
  readonly repeat?: RepeatSettings;
  /** Displayed in array order. */
  readonly sections: readonly Section[];
  readonly metadata?: Metadata;
}

export interface QuestionLocation {
  readonly question: Question;
  readonly section: Section;
  /** True when answered per repeat instance. */
  readonly repeatable: boolean;
}

const indexes = new WeakMap<QuestionnaireDefinition, ReadonlyMap<string, QuestionLocation>>();

/** Question lookup by id, computed once per definition object. */
export function indexQuestions(
  definition: QuestionnaireDefinition,
): ReadonlyMap<string, QuestionLocation> {
  let index = indexes.get(definition);
  if (index === undefined) {
    const map = new Map<string, QuestionLocation>();
    for (const section of definition.sections) {
      for (const question of section.questions) {
        map.set(question.id, { question, section, repeatable: section.repeatable === true });
      }
    }
    index = map;
    indexes.set(definition, index);
  }
  return index;
}

export function sharedSections(definition: QuestionnaireDefinition): readonly Section[] {
  return definition.sections.filter((section) => section.repeatable !== true);
}

export function repeatableSections(definition: QuestionnaireDefinition): readonly Section[] {
  return definition.sections.filter((section) => section.repeatable === true);
}

export function isChoiceQuestion(question: Question): question is ChoiceQuestion {
  return question.type === 'single_choice' || question.type === 'multi_choice';
}

export const DEFAULT_YES_NO_LABELS = { yes: { label: 'Yes' }, no: { label: 'No' } } as const;

/** "English / ಕನ್ನಡ", or just the English label. */
export function displayLabel({ label, labelKn }: BilingualLabel): string {
  return labelKn === undefined ? label : `${label} / ${labelKn}`;
}

/**
 * Options that currently apply to a choice question: its inline options, or its
 * catalog filtered by the parent answer. Empty when a catalog is not supplied or
 * the parent question is unanswered.
 */
export function resolveOptions(
  question: ChoiceQuestion,
  answersInScope: Answers,
  catalogs: OptionCatalogs = {},
): readonly ChoiceOption[] {
  if (question.options !== undefined) return question.options;
  if (question.catalog === undefined) return [];
  const all = catalogs[question.catalog.name] ?? [];
  const { filterBy } = question.catalog;
  if (filterBy === undefined) return all;
  const parent = answersInScope[filterBy];
  return typeof parent === 'string' ? all.filter((option) => option.parent === parent) : [];
}
