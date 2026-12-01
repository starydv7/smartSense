import { isEmptyAnswer } from './answers';
import {
  type Answers,
  type AnswerValue,
  type Condition,
  type QuestionnaireDefinition,
  type RepeatInstance,
  type ResponseAnswers,
  type Section,
} from './definition';

export interface Visibility {
  /** Applicable shared questions. */
  readonly shared: ReadonlySet<string>;
  /** Applicable questions of each repeat instance, by instance id. */
  readonly instances: ReadonlyMap<string, ReadonlySet<string>>;
}

/** True when a question currently applies (for repeatable questions, in that instance). */
export function isApplicable(
  visibility: Visibility,
  questionId: string,
  instanceId?: string,
): boolean {
  return instanceId === undefined
    ? visibility.shared.has(questionId)
    : (visibility.instances.get(instanceId)?.has(questionId) ?? false);
}

function compare(op: 'gt' | 'gte' | 'lt' | 'lte', left: number, right: number): boolean {
  switch (op) {
    case 'gt':
      return left > right;
    case 'gte':
      return left >= right;
    case 'lt':
      return left < right;
    case 'lte':
      return left <= right;
  }
}

/** Evaluates a condition against the applicable answers in scope. */
export function evaluateCondition(condition: Condition, answers: Answers): boolean {
  if ('all' in condition) return condition.all.every((part) => evaluateCondition(part, answers));
  if ('any' in condition) return condition.any.some((part) => evaluateCondition(part, answers));
  if ('not' in condition) return !evaluateCondition(condition.not, answers);

  const value: AnswerValue | undefined = answers[condition.question];
  const empty = isEmptyAnswer(value);
  switch (condition.op) {
    case 'is_empty':
      return empty;
    case 'not_empty':
      return !empty;
    case 'equals':
      return !empty && value === condition.value;
    case 'not_equals':
      return empty || value !== condition.value;
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte':
      return typeof value === 'number' && compare(condition.op, value, condition.value);
    case 'includes':
      return Array.isArray(value) && value.includes(condition.value);
    case 'excludes':
      return !Array.isArray(value) || !value.includes(condition.value);
  }
}

/**
 * Walks sections in order, adding applicable answers to `inScope` as it goes, so a
 * condition only ever sees earlier, applicable answers. Hiding a question therefore
 * also hides everything that depends on it.
 */
function walk(
  sections: readonly Section[],
  answers: Answers,
  inScope: Record<string, AnswerValue>,
): Set<string> {
  const applicable = new Set<string>();
  for (const section of sections) {
    for (const question of section.questions) {
      if (question.visibleWhen !== undefined && !evaluateCondition(question.visibleWhen, inScope))
        continue;
      applicable.add(question.id);
      const value = answers[question.id];
      if (value !== undefined) inScope[question.id] = value;
    }
  }
  return applicable;
}

/** Works out which questions apply. Re-run whenever answers change. */
export function computeVisibility(
  definition: QuestionnaireDefinition,
  response: ResponseAnswers,
): Visibility {
  const shared = definition.sections.filter((section) => section.repeatable !== true);
  const repeated = definition.sections.filter((section) => section.repeatable === true);
  const sharedInScope: Record<string, AnswerValue> = {};
  const sharedApplicable = walk(shared, response.shared, sharedInScope);
  const instances = new Map<string, ReadonlySet<string>>();
  for (const instance of response.instances) {
    // Each instance sees the shared answers plus its own, never another instance's.
    instances.set(instance.id, walk(repeated, instance.answers, { ...sharedInScope }));
  }
  return { shared: sharedApplicable, instances };
}

function split(answers: Answers, applicable: ReadonlySet<string> | undefined) {
  const kept: Record<string, AnswerValue> = {};
  const inactive: Record<string, AnswerValue> = {};
  for (const [id, value] of Object.entries(answers)) {
    (applicable?.has(id) === true ? kept : inactive)[id] = value;
  }
  return { kept, inactive };
}

/**
 * Inactive-answer policy: answers to questions that no longer apply are **kept** in
 * the draft (so they come back if the parent answer is changed back) but are never
 * validated or submitted. This splits a response into the applicable answers, which
 * are what gets submitted, and the inactive ones.
 */
export function partitionAnswers(
  definition: QuestionnaireDefinition,
  response: ResponseAnswers,
  visibility: Visibility = computeVisibility(definition, response),
): { readonly applicable: ResponseAnswers; readonly inactive: ResponseAnswers } {
  const shared = split(response.shared, visibility.shared);
  const applicable: RepeatInstance[] = [];
  const inactive: RepeatInstance[] = [];
  for (const instance of response.instances) {
    const parts = split(instance.answers, visibility.instances.get(instance.id));
    applicable.push({ id: instance.id, answers: parts.kept });
    if (Object.keys(parts.inactive).length > 0)
      inactive.push({ id: instance.id, answers: parts.inactive });
  }
  return {
    applicable: { shared: shared.kept, instances: applicable },
    inactive: { shared: shared.inactive, instances: inactive },
  };
}

/** Number of stored answers that currently do not apply. */
export function countInactiveAnswers(inactive: ResponseAnswers): number {
  return (
    Object.keys(inactive.shared).length +
    inactive.instances.reduce((total, instance) => total + Object.keys(instance.answers).length, 0)
  );
}
