import { isPlainObject } from '@smartsense/core';

import {
  type Answers,
  type AnswerValue,
  indexQuestions,
  type PhotoAnswer,
  type Question,
  type QuestionnaireDefinition,
  type QuestionType,
  type RepeatInstance,
  repeatableSections,
  type ResponseAnswers,
} from './definition';
import { errorWithIssues, type Issue } from './errors';

/** Identifies one answer: shared questions have no `instanceId`; repeatable ones need it. */
export interface AnswerTarget {
  readonly questionId: string;
  readonly instanceId?: string;
}

export const EMPTY_RESPONSE: ResponseAnswers = Object.freeze({ shared: {}, instances: [] });

export function isPhotoAnswer(value: unknown): value is PhotoAnswer {
  return (
    isPlainObject(value) &&
    value.kind === 'photo' &&
    typeof value.uri === 'string' &&
    typeof value.mimeType === 'string' &&
    (value.recognizedText === null || typeof value.recognizedText === 'string') &&
    Array.isArray(value.extractedItems) &&
    value.extractedItems.every((item) => typeof item === 'string') &&
    typeof value.reviewed === 'boolean'
  );
}

/** True when `value` has the JavaScript type stored for `type`. Does not check rules. */
export function matchesAnswerType(type: QuestionType, value: unknown): value is AnswerValue {
  switch (type) {
    case 'text':
    case 'date':
    case 'single_choice':
      return typeof value === 'string';
    case 'number':
      return Number.isSafeInteger(value);
    case 'yes_no':
      return typeof value === 'boolean';
    case 'multi_choice':
      return Array.isArray(value) && value.every((item) => typeof item === 'string');
    case 'photo':
      return isPhotoAnswer(value);
    default:
      return false;
  }
}

/** Unanswered means: no value, blank text, no selections or no photo. `false` ("No") is an answer. */
export function isEmptyAnswer(value: AnswerValue | undefined): boolean {
  if (value === undefined) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'object') return (value as PhotoAnswer).uri.trim() === '';
  return false;
}

function cloneValue(value: AnswerValue): AnswerValue {
  if (Array.isArray(value)) return [...(value as string[])];
  if (typeof value === 'object') {
    const photo = value as PhotoAnswer;
    return { ...photo, extractedItems: [...photo.extractedItems] };
  }
  return value;
}

function defaultsFor(questions: Iterable<Question>): Answers {
  const answers: Record<string, AnswerValue> = {};
  for (const question of questions) {
    if (question.defaultValue !== undefined)
      answers[question.id] = cloneValue(question.defaultValue);
  }
  return answers;
}

/** Shared defaults and no instances. Instances get their defaults when added. */
export function initialAnswers(definition: QuestionnaireDefinition): ResponseAnswers {
  const shared = definition.sections
    .filter((section) => section.repeatable !== true)
    .flatMap((s) => s.questions);
  return { shared: defaultsFor(shared), instances: [] };
}

/** Next free id of the form `instance-N`, for when no generator is supplied. */
function sequentialId(response: ResponseAnswers): string {
  const used = response.instances.map((instance) =>
    Number(/^instance-(\d+)$/.exec(instance.id)?.[1] ?? 0),
  );
  return `instance-${Math.max(0, ...used) + 1}`;
}

/**
 * Appends a repeat instance with its default answers. Its id is permanent: it is the
 * instance's code and never changes when answers are edited or the draft is resumed.
 */
export function addInstance(
  definition: QuestionnaireDefinition,
  response: ResponseAnswers,
  instanceId: string = sequentialId(response),
): { readonly response: ResponseAnswers; readonly instanceId: string } {
  if (repeatableSections(definition).length === 0) {
    throw errorWithIssues('invalid_answers', 'Cannot add an instance', [
      { path: 'instances', message: 'this questionnaire has no repeatable sections' },
    ]);
  }
  if (
    instanceId.trim() === '' ||
    response.instances.some((instance) => instance.id === instanceId)
  ) {
    throw errorWithIssues('invalid_answers', 'Cannot add an instance', [
      { path: `instances.${instanceId}`, message: 'needs a new, non-empty id' },
    ]);
  }
  const answers = defaultsFor(
    repeatableSections(definition).flatMap((section) => section.questions),
  );
  return {
    response: { ...response, instances: [...response.instances, { id: instanceId, answers }] },
    instanceId,
  };
}

/** Removes a repeat instance and all of its answers. Only ever done on an explicit request. */
export function removeInstance(response: ResponseAnswers, instanceId: string): ResponseAnswers {
  return {
    ...response,
    instances: response.instances.filter((instance) => instance.id !== instanceId),
  };
}

/**
 * Number of instances the response should have according to `repeat.countQuestionId`,
 * or `null` when there is no count question or it is unanswered. When the count
 * question does not apply, its `inapplicableValue` (or 0) is used.
 */
export function expectedInstanceCount(
  definition: QuestionnaireDefinition,
  response: ResponseAnswers,
  countApplies: boolean,
): number | null {
  const id = definition.repeat?.countQuestionId;
  if (id === undefined) return null;
  if (!countApplies) {
    const location = indexQuestions(definition).get(id);
    const fallback = location?.question.inapplicableValue;
    return typeof fallback === 'number' ? fallback : 0;
  }
  const value = response.shared[id];
  return typeof value === 'number' && value >= 0 ? value : null;
}

/**
 * Adds instances until there are as many as the count question asks for. Never
 * removes any: when the count drops, existing records and their answers are kept and
 * validation reports the mismatch so a person decides which to remove.
 */
export function syncInstances(
  definition: QuestionnaireDefinition,
  response: ResponseAnswers,
  countApplies: boolean,
  generateId?: () => string,
): ResponseAnswers {
  const expected = expectedInstanceCount(definition, response, countApplies);
  let next = response;
  while (expected !== null && next.instances.length < expected) {
    next = addInstance(definition, next, generateId?.() ?? sequentialId(next)).response;
  }
  return next;
}

/** Display name of an instance, e.g. "Household member 2 · Ravi" (from `repeat.titleQuestionId`). */
export function instanceTitle(
  definition: QuestionnaireDefinition,
  response: ResponseAnswers,
  instanceId: string,
): string {
  const index = response.instances.findIndex((instance) => instance.id === instanceId);
  const base = `${definition.repeat?.itemLabel ?? 'Item'} ${index + 1}`;
  const titleId = definition.repeat?.titleQuestionId;
  const name = titleId === undefined ? undefined : response.instances[index]?.answers[titleId];
  return typeof name === 'string' && name.trim() !== '' ? `${base} · ${name.trim()}` : base;
}

/** Answers of one instance, or the shared answers when `instanceId` is omitted. */
export function getScopeAnswers(response: ResponseAnswers, instanceId?: string): Answers {
  if (instanceId === undefined) return response.shared;
  return response.instances.find((instance) => instance.id === instanceId)?.answers ?? {};
}

export function getAnswer(
  response: ResponseAnswers,
  { questionId, instanceId }: AnswerTarget,
): AnswerValue | undefined {
  return getScopeAnswers(response, instanceId)[questionId];
}

function withScope(
  response: ResponseAnswers,
  instanceId: string | undefined,
  update: (answers: Answers) => Answers,
): ResponseAnswers {
  if (instanceId === undefined) return { ...response, shared: update(response.shared) };
  return {
    ...response,
    instances: response.instances.map((instance) =>
      instance.id === instanceId ? { ...instance, answers: update(instance.answers) } : instance,
    ),
  };
}

/**
 * Returns new answers with one answer set. Every other answer, including other
 * instances, is left as it was. `null` or an empty value clears the answer.
 * Throws `invalid_answers` for unknown questions, the wrong scope, or wrong value types.
 */
export function setAnswer(
  definition: QuestionnaireDefinition,
  response: ResponseAnswers,
  { questionId, instanceId }: AnswerTarget,
  value: AnswerValue | null,
): ResponseAnswers {
  const location = indexQuestions(definition).get(questionId);
  const fail = (message: string) =>
    errorWithIssues('invalid_answers', 'Cannot set answer', [{ path: questionId, message }]);
  if (location === undefined) throw fail('is not a question in this questionnaire');
  if (location.repeatable) {
    if (instanceId === undefined) throw fail('is answered per instance; pass an instanceId');
    if (!response.instances.some((instance) => instance.id === instanceId))
      throw fail(`has no instance "${instanceId}"`);
  } else if (instanceId !== undefined) {
    throw fail('is answered once per response; do not pass an instanceId');
  }
  if (
    value !== null &&
    !matchesAnswerType(location.question.type, value) &&
    !isEmptyAnswer(value)
  ) {
    throw fail(`has the wrong value type for a ${location.question.type} question`);
  }
  return withScope(response, instanceId, (answers) => {
    if (value === null || isEmptyAnswer(value)) {
      const { [questionId]: _removed, ...rest } = answers;
      return rest;
    }
    return { ...answers, [questionId]: cloneValue(value) };
  });
}

function checkScope(
  definition: QuestionnaireDefinition,
  input: unknown,
  repeatable: boolean,
  path: string,
  issues: Issue[],
): Answers {
  if (!isPlainObject(input)) {
    issues.push({ path, message: 'must be an object' });
    return {};
  }
  const index = indexQuestions(definition);
  const answers: Record<string, AnswerValue> = {};
  for (const [id, value] of Object.entries(input)) {
    const location = index.get(id);
    if (location === undefined) {
      issues.push({
        path: `${path}.${id}`,
        message: 'is not a question in this questionnaire version',
      });
    } else if (location.repeatable !== repeatable) {
      issues.push({
        path: `${path}.${id}`,
        message: repeatable
          ? 'is a shared question, not a per-instance one'
          : 'is a per-instance question, not a shared one',
      });
    } else if (!matchesAnswerType(location.question.type, value)) {
      issues.push({
        path: `${path}.${id}`,
        message: `has the wrong value type for a ${location.question.type} question`,
      });
    } else {
      answers[id] = cloneValue(value);
    }
  }
  return answers;
}

/**
 * Checks that `input` is answers for `definition`: every key is a known question in
 * the right scope, every value has the right type, and instance ids are unique.
 * Used for stored, imported and autosaved data.
 */
export function checkAnswers(
  definition: QuestionnaireDefinition,
  input: unknown,
  path = 'answers',
):
  | { readonly ok: true; readonly answers: ResponseAnswers }
  | { readonly ok: false; readonly issues: Issue[] } {
  const issues: Issue[] = [];
  if (!isPlainObject(input))
    return {
      ok: false,
      issues: [{ path, message: 'must be an object with shared and instances' }],
    };
  for (const key of Object.keys(input)) {
    if (key !== 'shared' && key !== 'instances')
      issues.push({ path: `${path}.${key}`, message: 'is not a recognized property' });
  }
  const shared = checkScope(definition, input.shared, false, `${path}.shared`, issues);
  const instances: RepeatInstance[] = [];
  if (!Array.isArray(input.instances)) {
    issues.push({ path: `${path}.instances`, message: 'must be a list' });
  } else {
    if (input.instances.length > 0 && repeatableSections(definition).length === 0) {
      issues.push({
        path: `${path}.instances`,
        message: 'must be empty: this questionnaire has no repeatable sections',
      });
    }
    const ids = new Set<string>();
    input.instances.forEach((instance: unknown, i) => {
      const at = `${path}.instances[${i}]`;
      if (!isPlainObject(instance)) return issues.push({ path: at, message: 'must be an object' });
      for (const key of Object.keys(instance)) {
        if (key !== 'id' && key !== 'answers')
          issues.push({ path: `${at}.${key}`, message: 'is not a recognized property' });
      }
      if (
        typeof instance.id !== 'string' ||
        instance.id.trim() === '' ||
        instance.id.length > 100
      ) {
        return issues.push({ path: `${at}.id`, message: 'must be 1-100 characters' });
      }
      if (ids.has(instance.id))
        return issues.push({ path: `${at}.id`, message: 'duplicates another instance' });
      ids.add(instance.id);
      instances.push({
        id: instance.id,
        answers: checkScope(definition, instance.answers, true, `${at}.answers`, issues),
      });
    });
  }
  return issues.length === 0 ? { ok: true, answers: { shared, instances } } : { ok: false, issues };
}
