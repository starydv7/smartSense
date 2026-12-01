import { err, isPlainObject, ok } from '@smartsense/core';
import type { Result } from '@smartsense/types';

import { matchesAnswerType } from './answers';
import {
  DEFINITION_SCHEMA_VERSION,
  QUESTION_TYPES,
  type QuestionnaireDefinition,
  type QuestionType,
  type ValidationCode,
} from './definition';
import { errorWithIssues, type Issue, QuestionnaireError } from './errors';
import { isValidDate, type ValidatorRegistry } from './validation';

export interface DefinitionValidationOptions {
  /** When given, every `customRules[].name` must be registered here. */
  readonly validators?: ValidatorRegistry;
}

/** Ids such as `Q1`, `Q17_other`, `household`. */
const idPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
/** Payload field names such as `household_code`. */
const fieldPattern = /^[a-z][a-z0-9_]{0,63}$/;
const maxConditionDepth = 8;
const maxTextLength = 1000;

const validationCodes: ReadonlySet<string> = new Set<ValidationCode>([
  'required',
  'type',
  'pattern',
  'min_length',
  'max_length',
  'min',
  'max',
  'integer',
  'date',
  'min_date',
  'max_date',
  'option',
  'min_selected',
  'max_selected',
  'unreviewed',
  'instance_count',
  'custom',
]);

const commonQuestionKeys = [
  'id',
  'type',
  'label',
  'labelKn',
  'helpText',
  'placeholder',
  'required',
  'defaultValue',
  'visibleWhen',
  'customRules',
  'messages',
  'dbKey',
  'inapplicableValue',
  'voice',
  'metadata',
];

const choiceKeys = ['options', 'catalog', 'searchable', 'codeKey'];

const typeKeys: Readonly<Record<QuestionType, readonly string[]>> = {
  text: ['minLength', 'maxLength', 'charset', 'spokenInput'],
  number: ['min', 'max', 'display', 'spokenInput'],
  date: ['minDate', 'maxDate'],
  yes_no: [],
  single_choice: choiceKeys,
  multi_choice: [...choiceKeys, 'minSelected', 'maxSelected'],
  photo: ['mimeTypeKey', 'requireReview'],
};

interface KnownQuestion {
  readonly type: QuestionType;
  /** Option values, or `null` when options come from a catalog and are only known at run time. */
  readonly options: ReadonlySet<string> | null;
  readonly repeatable: boolean;
  readonly catalog: boolean;
}

/** Collects every problem in one pass so authors can fix a definition at once. */
class Checker {
  readonly issues: Issue[] = [];
  /** Questions declared so far, in display order. Conditions may only use these. */
  readonly earlier = new Map<string, KnownQuestion>();
  /** Payload field names in use, to catch two questions writing the same field. */
  readonly fields = new Map<string, string>();

  constructor(private readonly settings: DefinitionValidationOptions) {}

  add(path: string, message: string) {
    this.issues.push({ path, message });
  }

  keys(obj: Record<string, unknown>, allowed: readonly string[], path: string) {
    for (const key of Object.keys(obj)) {
      if (!allowed.includes(key)) this.add(`${path}.${key}`, 'is not a recognized property');
    }
  }

  id(value: unknown, path: string): value is string {
    if (typeof value === 'string' && idPattern.test(value)) return true;
    this.add(path, 'must be 1-64 letters, digits, "-" or "_", starting with a letter or digit');
    return false;
  }

  field(value: unknown, path: string) {
    if (value === undefined) return;
    if (typeof value !== 'string' || !fieldPattern.test(value)) {
      return this.add(path, 'must be a lowercase field name like "household_code"');
    }
    const owner = this.fields.get(value);
    if (owner !== undefined) this.add(path, `"${value}" is already used by ${owner}`);
    else this.fields.set(value, path);
  }

  text(value: unknown, path: string, required: boolean) {
    if (value === undefined && !required) return;
    if (typeof value !== 'string' || value.trim() === '' || value.length > maxTextLength) {
      this.add(path, `must be non-empty text of at most ${maxTextLength} characters`);
    }
  }

  bool(value: unknown, path: string) {
    if (value !== undefined && typeof value !== 'boolean') this.add(path, 'must be true or false');
  }

  wholeNumber(
    value: unknown,
    path: string,
    min = Number.MIN_SAFE_INTEGER,
    max = Number.MAX_SAFE_INTEGER,
  ) {
    if (value === undefined) return;
    if (!Number.isSafeInteger(value) || (value as number) < min || (value as number) > max) {
      this.add(
        path,
        min === Number.MIN_SAFE_INTEGER
          ? 'must be a whole number'
          : `must be a whole number from ${min} to ${max}`,
      );
    }
  }

  range(min: unknown, max: unknown, path: string) {
    if (typeof min === 'number' && typeof max === 'number' && min > max)
      this.add(path, 'minimum must not be greater than maximum');
    if (typeof min === 'string' && typeof max === 'string' && min > max)
      this.add(path, 'earliest date must not be after latest date');
  }

  metadata(value: unknown, path: string) {
    if (value === undefined) return;
    if (!isPlainObject(value)) return this.add(path, 'must be an object');
    for (const [key, entry] of Object.entries(value)) {
      if (!['string', 'number', 'boolean'].includes(typeof entry))
        this.add(`${path}.${key}`, 'must be text, a number or true/false');
    }
  }

  json(value: unknown, path: string, depth = 0): void {
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
    if (typeof value === 'number' && Number.isFinite(value)) return;
    if (depth > 10) return this.add(path, 'is nested too deeply');
    if (Array.isArray(value))
      return value.forEach((item, i) => this.json(item, `${path}[${i}]`, depth + 1));
    if (isPlainObject(value)) {
      for (const [key, entry] of Object.entries(value))
        this.json(entry, `${path}.${key}`, depth + 1);
      return;
    }
    this.add(path, 'must be plain JSON data');
  }

  bilingual(value: unknown, path: string) {
    if (!isPlainObject(value)) return this.add(path, 'must be { label, labelKn? }');
    this.keys(value, ['label', 'labelKn'], path);
    this.text(value.label, `${path}.label`, true);
    this.text(value.labelKn, `${path}.labelKn`, false);
  }

  choiceOptions(value: unknown, path: string): ReadonlySet<string> | null {
    if (!Array.isArray(value) || value.length === 0) {
      this.add(path, 'must be a non-empty list');
      return null;
    }
    const values = new Set<string>();
    value.forEach((option: unknown, i) => {
      const at = `${path}[${i}]`;
      if (!isPlainObject(option)) return this.add(at, 'must be an object');
      this.keys(option, ['value', 'label', 'labelKn', 'code', 'parent'], at);
      if (
        typeof option.value !== 'string' ||
        option.value.trim() === '' ||
        option.value.length > 200
      ) {
        this.add(`${at}.value`, 'must be non-empty text of at most 200 characters');
      } else if (values.has(option.value)) {
        this.add(`${at}.value`, 'duplicates another option');
      } else {
        values.add(option.value);
      }
      this.text(option.label, `${at}.label`, true);
      this.text(option.labelKn, `${at}.labelKn`, false);
      this.text(option.code, `${at}.code`, false);
      this.text(option.parent, `${at}.parent`, false);
    });
    return values;
  }

  condition(value: unknown, path: string, ownId: string, depth = 0): void {
    if (!isPlainObject(value)) return this.add(path, 'must be a condition object');
    if (depth >= maxConditionDepth)
      return this.add(path, `is nested more than ${maxConditionDepth} levels`);
    for (const group of ['all', 'any'] as const) {
      if (group in value) {
        this.keys(value, [group], path);
        const parts = value[group];
        if (!Array.isArray(parts) || parts.length === 0)
          return this.add(`${path}.${group}`, 'must be a non-empty list of conditions');
        parts.forEach((part: unknown, i) =>
          this.condition(part, `${path}.${group}[${i}]`, ownId, depth + 1),
        );
        return;
      }
    }
    if ('not' in value) {
      this.keys(value, ['not'], path);
      return this.condition(value.not, `${path}.not`, ownId, depth + 1);
    }

    const { question: ref, op } = value;
    if (typeof ref !== 'string') return this.add(`${path}.question`, 'must be a question id');
    if (ref === ownId) return this.add(`${path}.question`, 'refers to the question itself');
    const target = this.earlier.get(ref);
    if (target === undefined) {
      return this.add(
        `${path}.question`,
        `must refer to an earlier question ("${ref}" is not declared before this one); this also prevents circular conditions`,
      );
    }

    const at = `${path}.op`;
    const checkOption = (option: unknown) => {
      if (typeof option !== 'string') return this.add(`${path}.value`, 'must be an option value');
      if (target.options !== null && !target.options.has(option))
        this.add(`${path}.value`, "must be one of the question's option values");
    };
    switch (op) {
      case 'is_empty':
      case 'not_empty':
        this.keys(value, ['question', 'op'], path);
        return;
      case 'gt':
      case 'gte':
      case 'lt':
      case 'lte':
        this.keys(value, ['question', 'op', 'value'], path);
        if (target.type !== 'number') return this.add(at, `"${op}" needs a number question`);
        if (typeof value.value !== 'number' || !Number.isFinite(value.value))
          this.add(`${path}.value`, 'must be a number');
        return;
      case 'includes':
      case 'excludes':
        this.keys(value, ['question', 'op', 'value'], path);
        if (target.type !== 'multi_choice')
          return this.add(at, `"${op}" needs a multi_choice question`);
        return checkOption(value.value);
      case 'equals':
      case 'not_equals':
        this.keys(value, ['question', 'op', 'value'], path);
        if (target.type === 'multi_choice')
          return this.add(at, 'use "includes" or "excludes" for multi_choice questions');
        if (target.type === 'photo')
          return this.add(at, 'use "is_empty" or "not_empty" for photo questions');
        if (!matchesAnswerType(target.type, value.value))
          return this.add(`${path}.value`, `must be a valid answer for a ${target.type} question`);
        if (target.type === 'single_choice') checkOption(value.value);
        return;
      default:
        this.add(
          at,
          'must be one of equals, not_equals, is_empty, not_empty, gt, gte, lt, lte, includes, excludes',
        );
    }
  }

  question(value: unknown, path: string, repeatable: boolean) {
    if (!isPlainObject(value)) return this.add(path, 'must be an object');
    const { type } = value;
    if (typeof type !== 'string' || !(QUESTION_TYPES as readonly string[]).includes(type)) {
      this.add(
        `${path}.type`,
        `is not a supported question type (${String(type)}); supported: ${QUESTION_TYPES.join(', ')}`,
      );
      return;
    }
    const questionType = type as QuestionType;
    this.keys(value, [...commonQuestionKeys, ...typeKeys[questionType]], path);

    const id = value.id;
    const validId = this.id(id, `${path}.id`);
    const duplicate = validId && this.earlier.has(id);
    if (duplicate) this.add(`${path}.id`, `duplicates question id "${id}"`);
    this.text(value.label, `${path}.label`, true);
    this.text(value.labelKn, `${path}.labelKn`, false);
    this.text(value.helpText, `${path}.helpText`, false);
    this.text(value.placeholder, `${path}.placeholder`, false);
    this.bool(value.required, `${path}.required`);
    this.bool(value.voice, `${path}.voice`);
    this.field(value.dbKey, `${path}.dbKey`);
    if (value.inapplicableValue !== undefined) {
      this.json(value.inapplicableValue, `${path}.inapplicableValue`);
      if (value.dbKey === undefined)
        this.add(`${path}.inapplicableValue`, 'needs a dbKey to be submitted under');
      if (value.visibleWhen === undefined)
        this.add(`${path}.inapplicableValue`, 'only applies to conditional questions');
    }
    this.metadata(value.metadata, `${path}.metadata`);

    if (value.messages !== undefined) {
      if (!isPlainObject(value.messages)) this.add(`${path}.messages`, 'must be an object');
      else {
        for (const [code, message] of Object.entries(value.messages)) {
          if (!validationCodes.has(code))
            this.add(`${path}.messages.${code}`, 'is not a validation code');
          else this.text(message, `${path}.messages.${code}`, true);
        }
      }
    }

    if (value.customRules !== undefined) {
      if (!Array.isArray(value.customRules)) this.add(`${path}.customRules`, 'must be a list');
      else {
        value.customRules.forEach((rule: unknown, i) => {
          const at = `${path}.customRules[${i}]`;
          if (!isPlainObject(rule)) return this.add(at, 'must be an object');
          this.keys(rule, ['name', 'params', 'message'], at);
          if (typeof rule.name !== 'string' || rule.name === '')
            this.add(`${at}.name`, 'must be a validator name');
          else if (
            this.settings.validators !== undefined &&
            !(rule.name in this.settings.validators)
          ) {
            this.add(`${at}.name`, `refers to validator "${rule.name}", which is not registered`);
          }
          if (rule.params !== undefined) this.json(rule.params, `${at}.params`);
          this.text(rule.message, `${at}.message`, false);
        });
      }
    }

    let options: ReadonlySet<string> | null = null;
    let catalog = false;
    switch (questionType) {
      case 'text':
        this.wholeNumber(value.minLength, `${path}.minLength`, 0, 100000);
        this.wholeNumber(value.maxLength, `${path}.maxLength`, 0, 100000);
        this.range(value.minLength, value.maxLength, path);
        if (
          value.charset !== undefined &&
          value.charset !== 'digits' &&
          value.charset !== 'alphanumeric'
        ) {
          this.add(`${path}.charset`, 'must be "digits" or "alphanumeric"');
        }
        if (value.spokenInput !== undefined) {
          if (!isPlainObject(value.spokenInput))
            this.add(`${path}.spokenInput`, 'must be an object');
          else {
            this.keys(
              value.spokenInput,
              ['kannadaLetters', 'stripPrefixes'],
              `${path}.spokenInput`,
            );
            this.bool(value.spokenInput.kannadaLetters, `${path}.spokenInput.kannadaLetters`);
            const prefixes = value.spokenInput.stripPrefixes;
            if (
              prefixes !== undefined &&
              (!Array.isArray(prefixes) ||
                !prefixes.every((p) => typeof p === 'string' && p.trim() !== ''))
            ) {
              this.add(`${path}.spokenInput.stripPrefixes`, 'must be a list of phrases');
            }
          }
        }
        break;
      case 'number':
        this.wholeNumber(value.min, `${path}.min`);
        this.wholeNumber(value.max, `${path}.max`);
        this.range(value.min, value.max, path);
        if (value.display !== undefined && value.display !== 'input' && value.display !== 'list') {
          this.add(`${path}.display`, 'must be "input" or "list"');
        }
        if (
          value.display === 'list' &&
          (value.min === undefined ||
            value.max === undefined ||
            (value.max as number) - (value.min as number) > 200)
        ) {
          this.add(`${path}.display`, '"list" needs min and max at most 200 apart');
        }
        if (value.spokenInput !== undefined) {
          if (!isPlainObject(value.spokenInput))
            this.add(`${path}.spokenInput`, 'must be an object');
          else {
            this.keys(value.spokenInput, ['kannadaNumberWords'], `${path}.spokenInput`);
            this.bool(
              value.spokenInput.kannadaNumberWords,
              `${path}.spokenInput.kannadaNumberWords`,
            );
          }
        }
        break;
      case 'date':
        for (const key of ['minDate', 'maxDate']) {
          const bound = value[key];
          if (bound !== undefined && (typeof bound !== 'string' || !isValidDate(bound)))
            this.add(`${path}.${key}`, 'must be a date as YYYY-MM-DD');
        }
        this.range(value.minDate, value.maxDate, path);
        break;
      case 'single_choice':
      case 'multi_choice': {
        const hasOptions = value.options !== undefined;
        const hasCatalog = value.catalog !== undefined;
        if (hasOptions === hasCatalog) {
          this.add(path, 'needs exactly one of "options" or "catalog"');
        } else if (hasOptions) {
          options = this.choiceOptions(value.options, `${path}.options`);
        } else {
          catalog = true;
          const at = `${path}.catalog`;
          if (!isPlainObject(value.catalog)) this.add(at, 'must be { name, filterBy? }');
          else {
            this.keys(value.catalog, ['name', 'filterBy'], at);
            if (typeof value.catalog.name !== 'string' || !fieldPattern.test(value.catalog.name))
              this.add(`${at}.name`, 'must be a catalog name like "districts"');
            const parent = value.catalog.filterBy;
            if (parent !== undefined) {
              const known = typeof parent === 'string' ? this.earlier.get(parent) : undefined;
              if (known === undefined || known.type !== 'single_choice')
                this.add(`${at}.filterBy`, 'must be an earlier single_choice question');
            }
          }
        }
        this.bool(value.searchable, `${path}.searchable`);
        this.field(value.codeKey, `${path}.codeKey`);
        if (value.codeKey !== undefined && questionType !== 'single_choice')
          this.add(`${path}.codeKey`, 'is only supported for single_choice');
        if (questionType === 'multi_choice') {
          const size = options?.size ?? Number.MAX_SAFE_INTEGER;
          this.wholeNumber(value.minSelected, `${path}.minSelected`, 0, size);
          this.wholeNumber(value.maxSelected, `${path}.maxSelected`, 0, size);
          this.range(value.minSelected, value.maxSelected, path);
        }
        break;
      }
      case 'photo':
        this.field(value.mimeTypeKey, `${path}.mimeTypeKey`);
        this.bool(value.requireReview, `${path}.requireReview`);
        if (value.voice !== false)
          this.add(`${path}.voice`, 'must be false: a photo cannot be given by voice');
        break;
      case 'yes_no':
        break;
    }

    if (value.defaultValue !== undefined) {
      const at = `${path}.defaultValue`;
      if (!matchesAnswerType(questionType, value.defaultValue) || questionType === 'photo') {
        this.add(at, `must be a valid answer for a ${questionType} question`);
      } else if (options !== null) {
        const chosen: unknown[] = Array.isArray(value.defaultValue)
          ? value.defaultValue
          : [value.defaultValue];
        if (!chosen.every((item) => options.has(item as string)))
          this.add(at, "must use the question's option values");
      }
    }

    // Conditions see only earlier questions; then this one becomes available to later ones.
    if (value.visibleWhen !== undefined)
      this.condition(value.visibleWhen, `${path}.visibleWhen`, validId ? id : '');
    if (validId && !duplicate)
      this.earlier.set(id, { type: questionType, options, repeatable, catalog });
  }
}

/**
 * Validates untrusted input (an object or JSON text) as a questionnaire definition.
 * On success returns a deep, plain-data copy: functions, prototypes and unknown
 * properties cannot survive, so configuration can never run code.
 */
export function parseDefinition(
  input: unknown,
  options: DefinitionValidationOptions = {},
): Result<QuestionnaireDefinition, QuestionnaireError> {
  let data = input;
  if (typeof input === 'string') {
    try {
      data = JSON.parse(input) as unknown;
    } catch {
      return err(
        new QuestionnaireError(
          'invalid_definition',
          'The questionnaire definition is not valid JSON.',
        ),
      );
    }
  }
  if (!isPlainObject(data)) {
    return err(
      new QuestionnaireError(
        'invalid_definition',
        'The questionnaire definition must be an object.',
      ),
    );
  }
  if (data.schemaVersion !== DEFINITION_SCHEMA_VERSION) {
    return err(
      new QuestionnaireError(
        'invalid_definition',
        `Definition format version ${String(data.schemaVersion)} is not supported (expected ${DEFINITION_SCHEMA_VERSION}).`,
      ),
    );
  }

  const checker = new Checker(options);
  checker.keys(
    data,
    [
      'schemaVersion',
      'id',
      'version',
      'title',
      'description',
      'layout',
      'yesNoLabels',
      'repeat',
      'sections',
      'metadata',
    ],
    'definition',
  );
  checker.id(data.id, 'id');
  checker.wholeNumber(data.version, 'version', 1);
  if (data.version === undefined) checker.add('version', 'is required');
  checker.text(data.title, 'title', true);
  checker.text(data.description, 'description', false);
  if (data.layout !== undefined && data.layout !== 'sections' && data.layout !== 'single_page') {
    checker.add('layout', 'must be "sections" or "single_page"');
  }
  if (data.yesNoLabels !== undefined) {
    if (!isPlainObject(data.yesNoLabels)) checker.add('yesNoLabels', 'must be { yes, no }');
    else {
      checker.keys(data.yesNoLabels, ['yes', 'no'], 'yesNoLabels');
      checker.bilingual(data.yesNoLabels.yes, 'yesNoLabels.yes');
      checker.bilingual(data.yesNoLabels.no, 'yesNoLabels.no');
    }
  }
  checker.metadata(data.metadata, 'metadata');
  if (isPlainObject(data.repeat)) checker.field(data.repeat.codeKey, 'repeat.codeKey');

  let hasRepeatable = false;
  if (!Array.isArray(data.sections) || data.sections.length === 0) {
    checker.add('sections', 'must be a non-empty list');
  } else {
    const sectionIds = new Set<string>();
    data.sections.forEach((section: unknown, s) => {
      const path = `sections[${s}]`;
      if (!isPlainObject(section)) return checker.add(path, 'must be an object');
      checker.keys(section, ['id', 'title', 'description', 'repeatable', 'questions'], path);
      if (checker.id(section.id, `${path}.id`)) {
        if (sectionIds.has(section.id))
          checker.add(`${path}.id`, `duplicates section id "${section.id}"`);
        sectionIds.add(section.id);
      }
      checker.text(section.title, `${path}.title`, true);
      checker.text(section.description, `${path}.description`, false);
      checker.bool(section.repeatable, `${path}.repeatable`);
      const repeatable = section.repeatable === true;
      if (hasRepeatable && !repeatable) {
        checker.add(
          `${path}.repeatable`,
          'shared sections must come before all repeatable sections',
        );
      }
      hasRepeatable ||= repeatable;
      if (!Array.isArray(section.questions) || section.questions.length === 0) {
        return checker.add(`${path}.questions`, 'must be a non-empty list');
      }
      section.questions.forEach((question: unknown, q) =>
        checker.question(question, `${path}.questions[${q}]`, repeatable),
      );
    });
  }

  if (data.repeat !== undefined || hasRepeatable) {
    if (!isPlainObject(data.repeat)) {
      checker.add('repeat', 'is required when a section is repeatable, as { itemLabel }');
    } else {
      checker.keys(
        data.repeat,
        ['itemLabel', 'titleQuestionId', 'countQuestionId', 'codeKey'],
        'repeat',
      );
      checker.text(data.repeat.itemLabel, 'repeat.itemLabel', true);
      if (!hasRepeatable) checker.add('repeat', 'needs at least one repeatable section');
      const lookup = (key: string) => {
        const id = (data.repeat as Record<string, unknown>)[key];
        return typeof id === 'string' ? checker.earlier.get(id) : undefined;
      };
      if (data.repeat.titleQuestionId !== undefined) {
        const title = lookup('titleQuestionId');
        if (title === undefined || !title.repeatable || title.type !== 'text') {
          checker.add('repeat.titleQuestionId', 'must be a text question in a repeatable section');
        }
      }
      if (data.repeat.countQuestionId !== undefined) {
        const count = lookup('countQuestionId');
        if (count === undefined || count.repeatable || count.type !== 'number') {
          checker.add('repeat.countQuestionId', 'must be a number question in a shared section');
        }
      }
    }
  }

  if (checker.issues.length > 0) {
    return err(
      errorWithIssues(
        'invalid_definition',
        'The questionnaire definition is invalid',
        checker.issues,
      ),
    );
  }
  return ok(JSON.parse(JSON.stringify(data)) as QuestionnaireDefinition);
}

/** Like {@link parseDefinition} but throws. For definitions bundled with the app. */
export function defineQuestionnaire(
  definition: QuestionnaireDefinition,
  options: DefinitionValidationOptions = {},
): QuestionnaireDefinition {
  const result = parseDefinition(definition, options);
  if (!result.ok) throw result.error;
  return result.value;
}
