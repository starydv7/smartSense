import { testDefinition, validMember, validResponse, validShared } from '../../testing/fixtures';
import {
  addInstance,
  checkAnswers,
  EMPTY_RESPONSE,
  getAnswer,
  initialAnswers,
  removeInstance,
  setAnswer,
} from '../answers';
import {
  computeVisibility,
  evaluateCondition,
  isApplicable,
  partitionAnswers,
} from '../conditions';
import type { Question, ResponseAnswers } from '../definition';
import { findFirstIncomplete, getProgress, listPages } from '../progress';
import { defineQuestionnaire } from '../schema';
import { findError, validateAnswer, validateQuestionnaire } from '../validation';

const def = testDefinition;
const q = (id: string) =>
  def.sections.flatMap((s) => s.questions).find((x) => x.id === id) as Question;
const withMembers = (count: number, shared = validShared): ResponseAnswers => {
  let response: ResponseAnswers = { shared, instances: [] };
  for (let i = 0; i < count; i += 1) response = addInstance(def, response).response;
  return response;
};

describe('answer management', () => {
  it('changes one answer and preserves every unrelated answer', () => {
    const start: ResponseAnswers = { shared: { 's-name': 'North', 's-count': 2 }, instances: [] };
    const next = setAnswer(def, start, { questionId: 's-count' }, 3);
    expect(next.shared).toEqual({ 's-name': 'North', 's-count': 3 });
    expect(start.shared['s-count']).toBe(2);
    expect(setAnswer(def, next, { questionId: 's-name' }, null).shared).toEqual({ 's-count': 3 });
    expect(setAnswer(def, next, { questionId: 's-name' }, '   ').shared).toEqual({ 's-count': 3 });
  });

  it('keeps household-level and per-member answers separate', () => {
    let response = withMembers(1);
    response = setAnswer(def, response, { questionId: 'm-name', instanceId: 'instance-1' }, 'Ann');
    expect(response.shared).toEqual(validShared);
    expect(response.instances[0]?.answers).toEqual({ 'm-name': 'Ann' });
    expect(() => setAnswer(def, response, { questionId: 'm-name' }, 'Ann')).toThrow(
      'pass an instanceId',
    );
    expect(() =>
      setAnswer(def, response, { questionId: 's-name', instanceId: 'instance-1' }, 'X'),
    ).toThrow('do not pass an instanceId');
  });

  it('never lets one member overwrite another', () => {
    let response = withMembers(2);
    expect(response.instances.map((i) => i.id)).toEqual(['instance-1', 'instance-2']);
    response = setAnswer(def, response, { questionId: 'm-name', instanceId: 'instance-1' }, 'Ann');
    response = setAnswer(def, response, { questionId: 'm-name', instanceId: 'instance-2' }, 'Bo');
    response = setAnswer(def, response, { questionId: 'm-age', instanceId: 'instance-2' }, 12);
    expect(getAnswer(response, { questionId: 'm-name', instanceId: 'instance-1' })).toBe('Ann');
    expect(getAnswer(response, { questionId: 'm-name', instanceId: 'instance-2' })).toBe('Bo');
    expect(getAnswer(response, { questionId: 'm-age', instanceId: 'instance-1' })).toBeUndefined();

    const removed = removeInstance(response, 'instance-1');
    expect(removed.instances.map((i) => i.id)).toEqual(['instance-2']);
    // Ids are never reused, so a new member cannot inherit a removed member's identity.
    expect(addInstance(def, removed).instanceId).toBe('instance-3');
    expect(() =>
      setAnswer(def, response, { questionId: 'm-name', instanceId: 'ghost' }, 'X'),
    ).toThrow('has no instance');
  });

  it('rejects unknown questions and wrong value types', () => {
    expect(() => setAnswer(def, EMPTY_RESPONSE, { questionId: 'missing' }, 'x')).toThrow(
      'is not a question',
    );
    expect(() => setAnswer(def, EMPTY_RESPONSE, { questionId: 's-count' }, '2')).toThrow(
      'wrong value type for a number question',
    );
    expect(() => setAnswer(def, EMPTY_RESPONSE, { questionId: 's-count' }, 2.5)).toThrow(
      'wrong value type',
    );
    expect(() => setAnswer(def, EMPTY_RESPONSE, { questionId: 's-flag' }, 'yes')).toThrow(
      'wrong value type',
    );
  });

  it('applies defaults and checks stored answer structures', () => {
    const withDefaults = defineQuestionnaire({
      ...def,
      sections: [
        {
          id: 's',
          title: 'S',
          questions: [{ id: 'n', type: 'number', label: 'N', defaultValue: 3 }],
        },
        {
          id: 'r',
          title: 'R',
          repeatable: true,
          questions: [{ id: 'm', type: 'yes_no', label: 'M', defaultValue: false }],
        },
      ],
      repeat: { itemLabel: 'Item' },
    });
    expect(initialAnswers(withDefaults)).toEqual({ shared: { n: 3 }, instances: [] });
    expect(
      addInstance(withDefaults, initialAnswers(withDefaults)).response.instances[0]?.answers,
    ).toEqual({ m: false });

    expect(
      checkAnswers(def, {
        shared: { 's-name': 'x', 'm-name': 'misplaced', ghost: 1 },
        instances: [
          { id: 'a', answers: { 's-count': 1 } },
          { id: 'a', answers: {} },
        ],
      }),
    ).toEqual({
      ok: false,
      issues: [
        { path: 'answers.shared.m-name', message: 'is a per-instance question, not a shared one' },
        {
          path: 'answers.shared.ghost',
          message: 'is not a question in this questionnaire version',
        },
        {
          path: 'answers.instances[0].answers.s-count',
          message: 'is a shared question, not a per-instance one',
        },
        { path: 'answers.instances[1].id', message: 'duplicates another instance' },
      ],
    });
  });
});

describe('conditional logic', () => {
  it('shows follow-up questions only for the configured answers', () => {
    const shown = (shared: Record<string, unknown>) =>
      computeVisibility(def, { shared: shared as never, instances: [] }).shared;
    expect(shown({}).has('s-note')).toBe(false);
    expect(shown({ 's-flag': true }).has('s-note')).toBe(true);
    expect(shown({ 's-flag': false }).has('s-note')).toBe(false);
    expect(shown({ 's-kind': 'c' }).has('s-kind-c')).toBe(true);
  });

  it('re-evaluates dependent questions when a parent answer changes', () => {
    let response = withMembers(1);
    const target = { questionId: 'm-items', instanceId: 'instance-1' };
    response = setAnswer(def, response, target, ['x', 'other']);
    expect(isApplicable(computeVisibility(def, response), 'm-items-other', 'instance-1')).toBe(
      true,
    );
    response = setAnswer(def, response, target, ['x']);
    expect(isApplicable(computeVisibility(def, response), 'm-items-other', 'instance-1')).toBe(
      false,
    );
  });

  it('evaluates nested AND/OR groups, including references to shared answers', () => {
    const visible = (shared: Record<string, unknown>, member: Record<string, unknown>) =>
      isApplicable(
        computeVisibility(def, {
          shared: shared as never,
          instances: [{ id: 'i', answers: member as never }],
        }),
        'm-reason',
        'i',
      );
    expect(visible({}, { 'm-flag': false, 'm-age': 20 })).toBe(true);
    expect(visible({}, { 'm-flag': false, 'm-age': 10 })).toBe(false);
    expect(visible({ 's-flag': true }, { 'm-flag': false, 'm-age': 10 })).toBe(true);
    expect(visible({}, { 'm-flag': true, 'm-age': 20 })).toBe(false);
  });

  it('evaluates members independently', () => {
    const response: ResponseAnswers = {
      shared: {},
      instances: [
        { id: 'a', answers: { 'm-items': ['other'] } },
        { id: 'b', answers: { 'm-items': ['x'] } },
      ],
    };
    const visibility = computeVisibility(def, response);
    expect(isApplicable(visibility, 'm-items-other', 'a')).toBe(true);
    expect(isApplicable(visibility, 'm-items-other', 'b')).toBe(false);
  });

  it('evaluates every operator', () => {
    const answers = { name: 'Sam', age: 30, items: ['a'], flag: false };
    const check = (condition: Parameters<typeof evaluateCondition>[0]) =>
      evaluateCondition(condition, answers);
    expect(check({ question: 'name', op: 'equals', value: 'Sam' })).toBe(true);
    expect(check({ question: 'name', op: 'not_equals', value: 'Sam' })).toBe(false);
    expect(check({ question: 'missing', op: 'not_equals', value: 'x' })).toBe(true);
    expect(check({ question: 'missing', op: 'is_empty' })).toBe(true);
    expect(check({ question: 'name', op: 'not_empty' })).toBe(true);
    expect(check({ question: 'age', op: 'gt', value: 29 })).toBe(true);
    expect(check({ question: 'age', op: 'gte', value: 31 })).toBe(false);
    expect(check({ question: 'age', op: 'lt', value: 31 })).toBe(true);
    expect(check({ question: 'age', op: 'lte', value: 29 })).toBe(false);
    expect(check({ question: 'missing', op: 'lt', value: 5 })).toBe(false);
    expect(check({ question: 'items', op: 'includes', value: 'a' })).toBe(true);
    expect(check({ question: 'items', op: 'excludes', value: 'b' })).toBe(true);
    expect(check({ question: 'flag', op: 'equals', value: false })).toBe(true);
    expect(check({ not: { question: 'name', op: 'is_empty' } })).toBe(true);
  });

  it('hides questions whose parent is itself hidden', () => {
    const chained = defineQuestionnaire({
      schemaVersion: 1,
      id: 'chain',
      version: 1,
      title: 'Chain',
      sections: [
        {
          id: 's',
          title: 'S',
          questions: [
            { id: 'a', type: 'yes_no', label: 'A' },
            {
              id: 'b',
              type: 'yes_no',
              label: 'B',
              visibleWhen: { question: 'a', op: 'equals', value: true },
            },
            {
              id: 'c',
              type: 'text',
              label: 'C',
              visibleWhen: { question: 'b', op: 'equals', value: true },
            },
          ],
        },
      ],
    });
    const visible = (shared: Record<string, boolean>) => [
      ...computeVisibility(chained, { shared, instances: [] }).shared,
    ];
    expect(visible({ a: true, b: true })).toEqual(['a', 'b', 'c']);
    expect(visible({ a: false, b: true })).toEqual(['a']);
  });

  it('keeps inactive answers in the draft but excludes them from submission', () => {
    const response: ResponseAnswers = {
      shared: { ...validShared, 's-note': 'stale' },
      instances: [{ id: 'instance-1', answers: { ...validMember, 'm-items-other': 'stale too' } }],
    };
    const { applicable, inactive } = partitionAnswers(def, response);
    expect(applicable.shared).toEqual(validShared);
    expect(applicable.instances[0]?.answers).toEqual(validMember);
    expect(inactive).toEqual({
      shared: { 's-note': 'stale' },
      instances: [{ id: 'instance-1', answers: { 'm-items-other': 'stale too' } }],
    });
    // Nothing was deleted: switching the parent back brings the answer back.
    const restored = setAnswer(def, response, { questionId: 's-flag' }, true);
    expect(partitionAnswers(def, restored).applicable.shared['s-note']).toBe('stale');
  });
});

describe('validation', () => {
  const code = (id: string, value: Parameters<typeof validateAnswer>[2]) =>
    validateAnswer(q(id), { sectionId: 's', instanceId: null }, value, {})?.code ?? null;

  it('applies each built-in rule', () => {
    expect(code('s-name', undefined)).toBe('required');
    expect(code('s-name', 'S')).toBe('min_length');
    expect(code('s-name', 'x'.repeat(41))).toBe('max_length');
    expect(code('s-count', -1)).toBe('min');
    expect(code('s-count', 31)).toBe('max');
    expect(code('s-count', 2.5)).toBe('integer');
    expect(code('s-count', '2')).toBe('type');
    expect(code('s-date', '2023-02-29')).toBe('date');
    expect(code('s-date', '2019-12-31')).toBe('min_date');
    expect(code('s-date', '2024-02-29')).toBeNull();
    expect(code('s-kind', 'zzz')).toBe('option');
    expect(code('m-items', ['x', 'nope'])).toBe('option');
    expect(code('m-items', ['x', 'x'])).toBe('option');
    expect(code('m-items', ['x', 'y', 'z', 'other'])).toBe('max_selected');
    expect(code('m-items', [])).toBe('required');
    expect(code('s-flag', false)).toBeNull();
    expect(code('s-flag', 'no')).toBe('type');
  });

  it('supports message overrides and custom (cross-question) validators, failing safely', () => {
    const question: Question = {
      id: 'count-check',
      type: 'number',
      label: 'Count',
      messages: { min: 'Too small!' },
      min: 1,
      customRules: [{ name: 'not-more-than', params: { question: 'total' } }],
    };
    const notMoreThan = jest.fn(
      (value: unknown, params: unknown, context: { answers: Record<string, unknown> }) => {
        const other = context.answers[(params as { question: string }).question];
        return typeof other === 'number' && (value as number) > other
          ? 'Cannot exceed the total.'
          : null;
      },
    );
    const run = (
      value: number,
      validators: Record<string, unknown> = { 'not-more-than': notMoreThan },
    ) =>
      validateAnswer(
        question,
        { sectionId: 's', instanceId: null },
        value,
        { total: 3 },
        { validators: validators as never },
      );
    expect(run(0)?.message).toBe('Too small!');
    expect(run(5)?.message).toBe('Cannot exceed the total.');
    expect(run(2)).toBeNull();
    expect(run(2, {})?.code).toBe('custom');
    expect(
      run(2, {
        'not-more-than': () => {
          throw new Error('bug');
        },
      })?.message,
    ).toBe('This answer is not valid.');
  });

  it('returns structured errors with question, section, instance, type and message', () => {
    const response: ResponseAnswers = {
      shared: { ...validShared, 's-count': 99 },
      instances: [{ id: 'instance-1', answers: { 'm-name': 'Ann' } }],
    };
    const result = validateQuestionnaire(def, response);
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([
      {
        questionId: 's-count',
        sectionId: 'site',
        instanceId: null,
        code: 'max',
        message: 'Enter a value of no more than 30.',
      },
      {
        questionId: 'm-age',
        sectionId: 'member-basics',
        instanceId: 'instance-1',
        code: 'required',
        message: 'This question is required.',
      },
      {
        questionId: 'm-items',
        sectionId: 'member-details',
        instanceId: 'instance-1',
        code: 'required',
        message: 'This question is required.',
      },
    ]);
    expect(findError(result, 'm-age', 'instance-1')?.code).toBe('required');
    expect(findError(result, 'm-age')).toBeUndefined();
  });

  it('accepts valid answers and ignores hidden required questions', () => {
    expect(validateQuestionnaire(def, validResponse).valid).toBe(true);
    expect(
      validateQuestionnaire(def, { ...validResponse, shared: { ...validShared, 's-note': '' } })
        .valid,
    ).toBe(true);
    const shown = validateQuestionnaire(def, {
      ...validResponse,
      shared: { ...validShared, 's-flag': true },
    });
    expect(shown.errors.map((e) => e.questionId)).toEqual(['s-note']);
  });

  it('validates a single page', () => {
    const response = withMembers(1, {});
    const page = validateQuestionnaire(def, response, {}, undefined, {
      sectionId: 'member-basics',
      instanceId: 'instance-1',
    });
    expect(page.errors.map((e) => e.questionId)).toEqual(['m-name', 'm-age']);
  });
});

describe('progress and navigation', () => {
  it('lists shared pages, then each member’s pages, preserving section order', () => {
    expect(
      listPages(def, validResponse).map(
        ({ page }) => `${page.instanceId ?? '-'}:${page.sectionId}`,
      ),
    ).toEqual([
      '-:site',
      '-:site-extra',
      'instance-1:member-basics',
      'instance-1:member-details',
      'instance-2:member-basics',
      'instance-2:member-details',
    ]);
  });

  it('counts applicable questions and reports page status', () => {
    const empty = getProgress(def, EMPTY_RESPONSE);
    expect(empty).toMatchObject({ answeredCount: 0, totalCount: 5, percent: 0, complete: false });
    expect(empty.pages.map((p) => p.status)).toEqual(['not_started', 'complete']);

    const partial = getProgress(def, {
      shared: { 's-name': 'North', 's-count': 99 },
      instances: [{ id: 'i', answers: {} }],
    });
    expect(partial.pages.map((p) => p.status)).toEqual([
      'has_errors',
      'complete',
      'not_started',
      'not_started',
    ]);
    // 5 applicable shared questions + 5 for the member (its two conditional questions are hidden).
    expect(partial.totalCount).toBe(10);

    const done = getProgress(def, validResponse);
    expect(done.complete).toBe(true);
    expect(done.unanswered).toContainEqual({ questionId: 'm-group', instanceId: 'instance-1' });
  });

  it('finds the first question needing attention', () => {
    expect(
      findFirstIncomplete(
        validateQuestionnaire(def, { shared: validShared, instances: [{ id: 'i', answers: {} }] }),
      ),
    ).toEqual({
      questionId: 'm-name',
      instanceId: 'i',
    });
    expect(findFirstIncomplete(validateQuestionnaire(def, validResponse))).toBeNull();
  });
});
