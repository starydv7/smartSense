import type { QuestionnaireDefinition } from './definition';
import { errorWithIssues, QuestionnaireError } from './errors';
import { type DefinitionValidationOptions, parseDefinition } from './schema';

/** Stable JSON with sorted object keys, for comparing definitions and answers by content. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, entry: unknown) =>
    entry !== null && typeof entry === 'object' && !Array.isArray(entry)
      ? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : entry,
  );
}

export interface DefinitionRegistry {
  /** Every registered definition, ordered by id then version. */
  readonly definitions: readonly QuestionnaireDefinition[];
  get(id: string, version: number): QuestionnaireDefinition | null;
  /** Highest registered version of a questionnaire. */
  latest(id: string): QuestionnaireDefinition | null;
}

/**
 * The questionnaires an application ships. Keep old versions registered while
 * responses that use them may still be opened. Every definition is validated, and two
 * definitions with the same id and version are rejected.
 */
export function createDefinitionRegistry(
  definitions: readonly QuestionnaireDefinition[],
  options: DefinitionValidationOptions = {},
): DefinitionRegistry {
  const byKey = new Map<string, QuestionnaireDefinition>();
  definitions.forEach((input, i) => {
    const parsed = parseDefinition(input, options);
    if (!parsed.ok) {
      throw new QuestionnaireError(
        'invalid_definition',
        `Definition ${i} is invalid. ${parsed.error.message}`,
        {
          issues: parsed.error.issues,
        },
      );
    }
    const key = `${parsed.value.id}@${parsed.value.version}`;
    if (byKey.has(key)) {
      throw errorWithIssues('version_conflict', 'Duplicate definition', [
        { path: key, message: 'is registered more than once' },
      ]);
    }
    byKey.set(key, parsed.value);
  });

  const sorted = [...byKey.values()].sort((a, b) =>
    a.id === b.id ? a.version - b.version : a.id < b.id ? -1 : 1,
  );
  return {
    definitions: sorted,
    get: (id, version) => byKey.get(`${id}@${version}`) ?? null,
    latest: (id) => sorted.filter((definition) => definition.id === id).at(-1) ?? null,
  };
}
