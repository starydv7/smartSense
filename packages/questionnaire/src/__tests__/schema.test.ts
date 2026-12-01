import { testDefinition } from '../../testing/fixtures';
import type { QuestionnaireDefinition } from '../definition';
import { createDefinitionRegistry } from '../registry';
import { defineQuestionnaire, parseDefinition } from '../schema';

type Mutable = Record<string, unknown> & { sections: Mutable[] };

/** Deep copy of the fixture with `edit` applied, for building invalid variants. */
function variant(edit: (definition: Mutable) => void): unknown {
  const copy = JSON.parse(JSON.stringify(testDefinition)) as Mutable;
  edit(copy);
  return copy;
}

const question = (d: Mutable, section: number, index: number) =>
  (d.sections[section]?.questions as Record<string, unknown>[])[index] as Record<string, unknown>;

function issuesOf(input: unknown) {
  const result = parseDefinition(input);
  if (result.ok) throw new Error('expected the definition to be rejected');
  return result.error.issues.map((issue) => `${issue.path} ${issue.message}`);
}

describe('parseDefinition', () => {
  it('accepts a valid definition and returns a plain-data copy', () => {
    const result = parseDefinition(testDefinition);
    expect(result).toEqual({ ok: true, value: testDefinition });
    expect(result.ok && result.value).not.toBe(testDefinition);
    expect(parseDefinition(JSON.stringify(testDefinition)).ok).toBe(true);
  });

  it('rejects malformed JSON and unsupported definition formats', () => {
    expect(parseDefinition('{ nope')).toMatchObject({
      ok: false,
      error: { kind: 'invalid_definition' },
    });
    expect(parseDefinition({ ...testDefinition, schemaVersion: 2 })).toMatchObject({
      error: { message: 'Definition format version 2 is not supported (expected 1).' },
    });
  });

  it('rejects question types the engine does not support', () => {
    for (const type of ['email', 'phone', 'signature']) {
      expect(issuesOf(variant((d) => (question(d, 0, 0).type = type)))).toEqual([
        expect.stringContaining(
          `sections[0].questions[0].type is not a supported question type (${type})`,
        ),
      ]);
    }
  });

  it('rejects duplicate ids (also across shared and repeatable sections), bad ids and unknown properties', () => {
    const issues = issuesOf(
      variant((d) => {
        question(d, 2, 0).id = 's-name';
        question(d, 0, 1).id = 'has space';
        question(d, 0, 2).colour = 'red';
        (d.sections[1] as Record<string, unknown>).id = 'site';
      }),
    );
    expect(issues).toEqual(
      expect.arrayContaining([
        'sections[2].questions[0].id duplicates question id "s-name"',
        expect.stringContaining('sections[0].questions[1].id must be 1-64'),
        'sections[0].questions[2].colour is not a recognized property',
        'sections[1].id duplicates section id "site"',
      ]),
    );
  });

  it('validates type-specific rules, options and defaults', () => {
    const issues = issuesOf(
      variant((d) => {
        Object.assign(question(d, 0, 0), { minLength: 10, maxLength: 5 });
        Object.assign(question(d, 0, 2), { min: 1.5 });
        Object.assign(question(d, 0, 1), { minDate: '2020-02-30' });
        Object.assign(question(d, 1, 0), {
          options: [
            { value: 'a', label: 'A' },
            { value: 'a', label: 'Again' },
          ],
        });
        Object.assign(question(d, 3, 0), { maxSelected: 9 });
        Object.assign(question(d, 2, 2), { defaultValue: 'g9' });
        Object.assign(question(d, 0, 3), { defaultValue: 'yes' });
      }),
    );
    expect(issues).toEqual(
      expect.arrayContaining([
        'sections[0].questions[0] minimum must not be greater than maximum',
        'sections[0].questions[2].min must be a whole number',
        'sections[0].questions[1].minDate must be a date as YYYY-MM-DD',
        'sections[1].questions[0].options[1].value duplicates another option',
        'sections[3].questions[0].maxSelected must be a whole number from 0 to 4',
        "sections[2].questions[2].defaultValue must use the question's option values",
        'sections[0].questions[3].defaultValue must be a valid answer for a yes_no question',
      ]),
    );
  });

  it('only allows conditions on earlier questions, preventing circular dependencies', () => {
    expect(
      issuesOf(
        variant((d) => (question(d, 0, 0).visibleWhen = { question: 's-count', op: 'not_empty' })),
      ),
    ).toEqual([expect.stringContaining('must refer to an earlier question ("s-count"')]);
    expect(
      issuesOf(
        variant((d) => (question(d, 0, 0).visibleWhen = { question: 's-name', op: 'not_empty' })),
      ),
    ).toEqual(['sections[0].questions[0].visibleWhen.question refers to the question itself']);
    // A shared question can never depend on a per-member answer, which comes later.
    expect(
      issuesOf(
        variant((d) => (question(d, 1, 0).visibleWhen = { question: 'm-name', op: 'not_empty' })),
      ),
    ).toEqual([expect.stringContaining('must refer to an earlier question ("m-name"')]);
  });

  it('checks that condition operators and values fit the referenced question', () => {
    const issues = issuesOf(
      variant((d) => {
        question(d, 3, 2).visibleWhen = {
          all: [
            { question: 's-name', op: 'gt', value: 3 },
            { question: 's-kind', op: 'equals', value: 'zzz' },
            { question: 'm-items', op: 'equals', value: 'x' },
            { question: 'm-age', op: 'includes', value: 'x' },
            { question: 'm-age', op: 'matches', value: 1 },
          ],
        };
      }),
    );
    expect(issues).toEqual([
      'sections[3].questions[2].visibleWhen.all[0].op "gt" needs a number question',
      "sections[3].questions[2].visibleWhen.all[1].value must be one of the question's option values",
      'sections[3].questions[2].visibleWhen.all[2].op use "includes" or "excludes" for multi_choice questions',
      'sections[3].questions[2].visibleWhen.all[3].op "includes" needs a multi_choice question',
      expect.stringContaining('sections[3].questions[2].visibleWhen.all[4].op must be one of'),
    ]);
  });

  it('requires shared sections before repeatable ones, and repeat settings when repeating', () => {
    expect(
      issuesOf(variant((d) => (d.sections = [d.sections[2] as Mutable, d.sections[0] as Mutable]))),
    ).toEqual(
      expect.arrayContaining([
        'sections[1].repeatable shared sections must come before all repeatable sections',
      ]),
    );
    expect(issuesOf(variant((d) => delete d.repeat))).toEqual([
      'repeat is required when a section is repeatable, as { itemLabel }',
    ]);
    expect(
      issuesOf(variant((d) => (d.repeat = { itemLabel: 'Member', titleQuestionId: 's-name' }))),
    ).toEqual(['repeat.titleQuestionId must be a text question in a repeatable section']);
  });

  it('rejects code and non-JSON data in configuration', () => {
    expect(
      issuesOf(
        variant((d) => (question(d, 0, 0).customRules = [{ name: 'x', params: { run: () => 1 } }])),
      ),
    ).toEqual(['sections[0].questions[0].customRules[0].params.run must be plain JSON data']);
    expect(issuesOf({ ...testDefinition, title: () => 'x' })).toEqual([
      expect.stringContaining('title'),
    ]);
  });

  it('requires custom rules to be registered when validators are given', () => {
    const withRule = variant((d) => (question(d, 0, 0).customRules = [{ name: 'no-digits' }]));
    expect(parseDefinition(withRule).ok).toBe(true);
    expect(parseDefinition(withRule, { validators: {} }).ok).toBe(false);
    expect(parseDefinition(withRule, { validators: { 'no-digits': () => null } }).ok).toBe(true);
  });

  it('defineQuestionnaire throws for invalid definitions', () => {
    expect(() => defineQuestionnaire({ ...testDefinition, sections: [] })).toThrow(
      'sections must be a non-empty list',
    );
  });
});

describe('createDefinitionRegistry', () => {
  const v2: QuestionnaireDefinition = { ...testDefinition, version: 2, title: 'Test form v2' };

  it('looks up exact versions and the latest version', () => {
    const registry = createDefinitionRegistry([v2, testDefinition]);
    expect(registry.get('test-form', 1)?.title).toBe('Test form');
    expect(registry.latest('test-form')?.version).toBe(2);
    expect(registry.get('test-form', 3)).toBeNull();
  });

  it('rejects duplicate versions and invalid definitions', () => {
    expect(() => createDefinitionRegistry([testDefinition, testDefinition])).toThrow(
      'Duplicate definition',
    );
    expect(() => createDefinitionRegistry([{ ...testDefinition, version: 0 }])).toThrow(
      'Definition 0 is invalid',
    );
  });
});
