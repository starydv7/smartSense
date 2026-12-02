import { type AppError, err, isPlainObject, ok } from '@smartsense/core';
import {
  type Autosave,
  createAutosave,
  createRepository,
  type Database,
  defineEntity,
  type Migration,
  type QueryExecutor,
} from '@smartsense/database';
import type { Result } from '@smartsense/types';

import { checkAnswers, EMPTY_RESPONSE, initialAnswers } from './answers';
import { computeVisibility, partitionAnswers } from './conditions';
import type {
  OptionCatalogs,
  QuestionnaireDefinition,
  RepeatInstance,
  ResponseAnswers,
} from './definition';
import { errorWithIssues, type Issue, QuestionnaireError } from './errors';
import { canonicalJson } from './registry';
import { parseDefinition } from './schema';
import {
  type PageRef,
  type ValidationOptions,
  validateQuestionnaire,
  type ValidatorRegistry,
} from './validation';

// ---------------------------------------------------------------------------
// Schema

/**
 * Creates the generic questionnaire tables. Add it to the app's migration list with a
 * version that fits the app's own sequence, e.g. `questionnaireMigration(1)`.
 */
export function questionnaireMigration(version: number): Migration {
  return {
    version,
    name: 'create questionnaire tables',
    async up(tx) {
      await tx.exec(`
        CREATE TABLE questionnaire_definitions (
          id TEXT PRIMARY KEY NOT NULL,
          questionnaire_id TEXT NOT NULL,
          version INTEGER NOT NULL CHECK (version > 0),
          content TEXT NOT NULL,
          saved_at TEXT NOT NULL,
          UNIQUE (questionnaire_id, version)
        );
        CREATE TABLE questionnaire_responses (
          id TEXT PRIMARY KEY NOT NULL,
          definition_id TEXT NOT NULL REFERENCES questionnaire_definitions(id) ON DELETE RESTRICT,
          questionnaire_id TEXT NOT NULL,
          questionnaire_version INTEGER NOT NULL CHECK (questionnaire_version > 0),
          status TEXT NOT NULL CHECK (status IN ('draft', 'completed')),
          answers TEXT NOT NULL,
          inactive_answers TEXT,
          position TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          completed_at TEXT,
          CHECK ((status = 'completed') = (completed_at IS NOT NULL))
        );
        CREATE INDEX questionnaire_responses_by_questionnaire
          ON questionnaire_responses (questionnaire_id, status, updated_at);
      `);
    },
  };
}

/**
 * Adds the table that keeps where each draft's conversation stands (current question,
 * history, open fallback, retry counters), saved in the same transaction as the
 * answers. Needs {@link questionnaireMigration} first.
 */
export function conversationSessionMigration(version: number): Migration {
  return {
    version,
    name: 'create conversation sessions table',
    async up(tx) {
      await tx.exec(`
        CREATE TABLE conversation_sessions (
          response_id TEXT PRIMARY KEY NOT NULL
            REFERENCES questionnaire_responses(id) ON DELETE CASCADE,
          state TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
    },
  };
}

interface DefinitionRow {
  readonly id: string;
  readonly questionnaireId: string;
  readonly version: number;
  readonly content: unknown;
  readonly savedAt: string;
}

interface ResponseRow {
  readonly id: string;
  readonly definitionId: string;
  readonly questionnaireId: string;
  readonly questionnaireVersion: number;
  readonly status: string;
  readonly answers: unknown;
  readonly inactiveAnswers: unknown;
  readonly position: unknown;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly completedAt: string | null;
}

const definitionsTable = defineEntity<DefinitionRow>({
  table: 'questionnaire_definitions',
  fields: {
    id: { type: 'text' },
    questionnaireId: { type: 'text', column: 'questionnaire_id' },
    version: { type: 'integer' },
    content: { type: 'json' },
    savedAt: { type: 'text', column: 'saved_at' },
  },
});

const responsesTable = defineEntity<ResponseRow>({
  table: 'questionnaire_responses',
  fields: {
    id: { type: 'text' },
    definitionId: { type: 'text', column: 'definition_id' },
    questionnaireId: { type: 'text', column: 'questionnaire_id' },
    questionnaireVersion: { type: 'integer', column: 'questionnaire_version' },
    status: { type: 'text' },
    answers: { type: 'json' },
    inactiveAnswers: { type: 'json', column: 'inactive_answers', nullable: true },
    position: { type: 'json', nullable: true },
    createdAt: { type: 'text', column: 'created_at' },
    updatedAt: { type: 'text', column: 'updated_at' },
    completedAt: { type: 'text', column: 'completed_at', nullable: true },
  },
});

const definitionKey = (questionnaireId: string, version: number) => `${questionnaireId}@${version}`;

// ---------------------------------------------------------------------------
// Records

export type ResponseStatus = 'draft' | 'completed';

/** `ready`: a draft whose applicable answers are all valid, so it can be completed. */
export type ResponseStage = 'in_progress' | 'ready' | 'completed';

export interface ResponseRecord {
  readonly id: string;
  readonly questionnaireId: string;
  /** The definition version the answers belong to. Never changes after creation. */
  readonly questionnaireVersion: number;
  readonly status: ResponseStatus;
  /**
   * Drafts: every answer, including those to questions that currently do not apply.
   * Completed: the submitted answers, which are applicable questions only.
   */
  readonly answers: ResponseAnswers;
  /** Completed only: answers to questions that did not apply at completion. Kept, never submitted. */
  readonly inactiveAnswers: ResponseAnswers;
  /** Where to resume. */
  readonly position: PageRef | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly completedAt: string | null;
}

export interface DraftSnapshot {
  readonly answers: ResponseAnswers;
  readonly position: PageRef | null;
  /**
   * Where the conversation stands (see `saveConversation`). Saved atomically with the
   * answers; needs {@link conversationSessionMigration}.
   */
  readonly conversation?: unknown;
}

export interface ResponseWithDefinition {
  readonly response: ResponseRecord;
  /** The exact definition version the response was created with. */
  readonly definition: QuestionnaireDefinition;
}

/** Stage of a response against the definition it was created with. */
export function getResponseStage(
  definition: QuestionnaireDefinition,
  response: ResponseRecord,
  options: ValidationOptions = {},
): ResponseStage {
  if (response.status === 'completed') return 'completed';
  return validateQuestionnaire(definition, response.answers, options).valid
    ? 'ready'
    : 'in_progress';
}

export const RESPONSES_EXPORT_FORMAT = 'smartsense.questionnaire-responses';
export const RESPONSES_EXPORT_FORMAT_VERSION = 1;

export interface ResponsesExport {
  readonly format: typeof RESPONSES_EXPORT_FORMAT;
  readonly formatVersion: typeof RESPONSES_EXPORT_FORMAT_VERSION;
  readonly exportedAt: string;
  /** Every definition version used by the exported responses. */
  readonly definitions: readonly QuestionnaireDefinition[];
  readonly responses: readonly ResponseRecord[];
}

export interface ResponseFilter {
  readonly questionnaireId?: string;
  readonly status?: ResponseStatus;
}

export interface ResponseStore {
  /**
   * Stores a definition snapshot. Idempotent for identical content; rejects a different
   * definition under an existing id and version (`version_conflict`).
   */
  saveDefinition(definition: QuestionnaireDefinition): Promise<void>;
  getDefinition(questionnaireId: string, version: number): Promise<QuestionnaireDefinition | null>;
  /** Creates a draft for `definition`, starting from its default values. */
  createDraft(
    definition: QuestionnaireDefinition,
    answers?: ResponseAnswers,
  ): Promise<ResponseRecord>;
  /** Replaces a draft's answers and position. Rejects completed responses (`not_editable`). */
  saveDraft(id: string, snapshot: DraftSnapshot): Promise<ResponseRecord>;
  getResponse(id: string): Promise<ResponseRecord | null>;
  /** The saved conversation position of a draft, or `null`. Needs {@link conversationSessionMigration}. */
  getConversation(id: string): Promise<unknown>;
  /** The response plus the definition version it was created with. */
  openResponse(id: string): Promise<ResponseWithDefinition>;
  /** Most recently updated first. */
  listResponses(filter?: ResponseFilter): Promise<ResponseRecord[]>;
  findLatestDraft(questionnaireId: string): Promise<ResponseRecord | null>;
  deleteResponse(id: string): Promise<boolean>;
  /**
   * Validates every applicable answer and marks the response completed, storing
   * inapplicable answers separately. Returns an `incomplete` error listing every
   * problem instead of completing when answers are missing or invalid.
   */
  completeResponse(id: string): Promise<Result<ResponseRecord, QuestionnaireError>>;
  /** Turns a completed response back into a draft for correction, restoring inactive answers. */
  reopenResponse(id: string): Promise<ResponseRecord>;
  exportResponses(filter?: ResponseFilter): Promise<ResponsesExport>;
  /**
   * Validates an export (object or JSON text) completely, then imports it in one
   * transaction: everything or nothing. Existing ids fail by default, or are skipped.
   */
  importResponses(
    input: unknown,
    options?: { readonly onConflict?: 'fail' | 'skip' },
  ): Promise<{ readonly imported: number; readonly skipped: number }>;
}

export interface ResponseStoreOptions {
  readonly database: Database;
  /** Custom validators referenced by definitions. */
  readonly validators?: ValidatorRegistry;
  /** Master lists for catalog-based choice questions, used when completing a response. */
  readonly catalogs?: OptionCatalogs;
  /** Id generator for new responses. Defaults to the database's (`crypto.randomUUID`). */
  readonly generateId?: () => string;
  readonly now?: () => Date;
}

function asResponseAnswers(value: unknown): ResponseAnswers {
  return isPlainObject(value) && isPlainObject(value.shared) && Array.isArray(value.instances)
    ? (value as unknown as ResponseAnswers)
    : EMPTY_RESPONSE;
}

function asPosition(value: unknown): PageRef | null {
  return isPlainObject(value) && typeof value.sectionId === 'string'
    ? {
        sectionId: value.sectionId,
        instanceId: typeof value.instanceId === 'string' ? value.instanceId : null,
      }
    : null;
}

function toRecord(row: ResponseRow): ResponseRecord {
  return {
    id: row.id,
    questionnaireId: row.questionnaireId,
    questionnaireVersion: row.questionnaireVersion,
    status: row.status === 'completed' ? 'completed' : 'draft',
    answers: asResponseAnswers(row.answers),
    inactiveAnswers: asResponseAnswers(row.inactiveAnswers),
    position: asPosition(row.position),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    completedAt: row.completedAt,
  };
}

/** Puts inactive answers back alongside applicable ones, instance by instance. */
function mergeAnswers(applicable: ResponseAnswers, inactive: ResponseAnswers): ResponseAnswers {
  const extra = new Map(inactive.instances.map((instance) => [instance.id, instance.answers]));
  const instances: RepeatInstance[] = applicable.instances.map((instance) => ({
    id: instance.id,
    answers: { ...extra.get(instance.id), ...instance.answers },
  }));
  return { shared: { ...inactive.shared, ...applicable.shared }, instances };
}

const notFound = (id: string) =>
  new QuestionnaireError('not_found', `No questionnaire response exists with id "${id}".`);

/**
 * Persists questionnaire definitions and responses in the local SQLite database.
 * Every operation is a single transaction and works offline.
 */
export function createResponseStore({
  database,
  validators = {},
  catalogs = {},
  generateId,
  now = () => new Date(),
}: ResponseStoreOptions): ResponseStore {
  const timestamp = () => now().toISOString();

  const loadDefinition = async (exec: QueryExecutor, id: string, version: number) => {
    const row = await createRepository(exec, definitionsTable).findById(definitionKey(id, version));
    if (row === null) return null;
    const parsed = parseDefinition(row.content, { validators });
    if (!parsed.ok) {
      throw new QuestionnaireError(
        'invalid_definition',
        `The stored definition ${definitionKey(id, version)} is no longer valid.`,
        {
          issues: parsed.error.issues,
        },
      );
    }
    return parsed.value;
  };

  const ensureDefinition = async (exec: QueryExecutor, definition: QuestionnaireDefinition) => {
    const repo = createRepository(exec, definitionsTable);
    const key = definitionKey(definition.id, definition.version);
    const existing = await repo.findById(key);
    if (existing === null) {
      await repo.create({
        id: key,
        questionnaireId: definition.id,
        version: definition.version,
        content: definition,
        savedAt: timestamp(),
      });
    } else if (canonicalJson(existing.content) !== canonicalJson(definition)) {
      throw new QuestionnaireError(
        'version_conflict',
        `Questionnaire "${definition.id}" version ${definition.version} is already stored with different content. Publish changes as a new version.`,
      );
    }
  };

  const validated = (definition: QuestionnaireDefinition) => {
    const parsed = parseDefinition(definition, { validators });
    if (!parsed.ok) throw parsed.error;
    return parsed.value;
  };

  const loadRow = async (exec: QueryExecutor, id: string) => {
    const row = await createRepository(exec, responsesTable).findById(id);
    if (row === null) throw notFound(id);
    return row;
  };

  const definitionFor = async (exec: QueryExecutor, row: ResponseRow) => {
    const definition = await loadDefinition(exec, row.questionnaireId, row.questionnaireVersion);
    if (definition === null) {
      throw new QuestionnaireError(
        'not_found',
        `The definition for response "${row.id}" is missing.`,
      );
    }
    return definition;
  };

  const requireAnswers = (
    definition: QuestionnaireDefinition,
    answers: unknown,
    path = 'answers',
  ) => {
    const checked = checkAnswers(definition, answers, path);
    if (!checked.ok)
      throw errorWithIssues(
        'invalid_answers',
        'Answers do not match the questionnaire',
        checked.issues,
      );
    return checked.answers;
  };

  /** Returns a problem with `position`, or `null` when it names an existing page. */
  const positionIssue = (
    definition: QuestionnaireDefinition,
    answers: ResponseAnswers,
    position: unknown,
  ): string | null => {
    if (position === null) return null;
    if (!isPlainObject(position) || typeof position.sectionId !== 'string')
      return 'must be null or { sectionId, instanceId }';
    const section = definition.sections.find((candidate) => candidate.id === position.sectionId);
    if (section === undefined) return 'is not a section of this questionnaire';
    if (section.repeatable === true) {
      return answers.instances.some((instance) => instance.id === position.instanceId)
        ? null
        : 'needs an existing instanceId';
    }
    return position.instanceId === null || position.instanceId === undefined
      ? null
      : 'must not have an instanceId for a shared section';
  };

  const list = async (exec: QueryExecutor, filter: ResponseFilter = {}) =>
    (
      await createRepository(exec, responsesTable).list({
        where: {
          ...(filter.questionnaireId === undefined
            ? {}
            : { questionnaireId: filter.questionnaireId }),
          ...(filter.status === undefined ? {} : { status: filter.status }),
        },
        orderBy: [{ field: 'updatedAt', direction: 'desc' }],
      })
    ).map(toRecord);

  return {
    saveDefinition: (definition) =>
      database.transaction((tx) => ensureDefinition(tx, validated(definition))),

    getDefinition: (id, version) => database.transaction((tx) => loadDefinition(tx, id, version)),

    createDraft: (input, answers) =>
      database.transaction(async (tx) => {
        const definition = validated(input);
        await ensureDefinition(tx, definition);
        const at = timestamp();
        const row = await createRepository(tx, responsesTable).create({
          ...(generateId === undefined ? {} : { id: generateId() }),
          definitionId: definitionKey(definition.id, definition.version),
          questionnaireId: definition.id,
          questionnaireVersion: definition.version,
          status: 'draft',
          answers: requireAnswers(definition, answers ?? initialAnswers(definition)),
          inactiveAnswers: null,
          position: null,
          createdAt: at,
          updatedAt: at,
          completedAt: null,
        });
        return toRecord(row);
      }),

    saveDraft: (id, snapshot) =>
      database.transaction(async (tx) => {
        const row = await loadRow(tx, id);
        if (row.status !== 'draft') {
          throw new QuestionnaireError(
            'not_editable',
            'This response is completed. Reopen it before changing answers.',
          );
        }
        const definition = await definitionFor(tx, row);
        const answers = requireAnswers(definition, snapshot.answers);
        const issue = positionIssue(definition, answers, snapshot.position);
        if (issue !== null)
          throw errorWithIssues('invalid_answers', 'Invalid position', [
            { path: 'position', message: issue },
          ]);
        const at = timestamp();
        const record = toRecord(
          await createRepository(tx, responsesTable).update(id, {
            answers,
            position: snapshot.position,
            updatedAt: at,
          }),
        );
        if (snapshot.conversation !== undefined) {
          await tx.run(
            `INSERT INTO conversation_sessions (response_id, state, updated_at) VALUES (?, ?, ?)
             ON CONFLICT (response_id) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at`,
            [id, JSON.stringify(snapshot.conversation), at],
          );
        }
        return record;
      }),

    getResponse: async (id) => {
      const row = await createRepository(database, responsesTable).findById(id);
      return row === null ? null : toRecord(row);
    },

    getConversation: async (id) => {
      const row = await database.first<{ state: string }>(
        'SELECT state FROM conversation_sessions WHERE response_id = ? LIMIT 1',
        [id],
      );
      if (row === null) return null;
      try {
        return JSON.parse(row.state) as unknown;
      } catch {
        // A damaged position is not fatal: the conversation restarts at the first open question.
        return null;
      }
    },

    openResponse: (id) =>
      database.transaction(async (tx) => {
        const row = await loadRow(tx, id);
        return { response: toRecord(row), definition: await definitionFor(tx, row) };
      }),

    listResponses: (filter) => list(database, filter),

    findLatestDraft: async (questionnaireId) =>
      (await list(database, { questionnaireId, status: 'draft' }))[0] ?? null,

    deleteResponse: (id) => createRepository(database, responsesTable).delete(id),

    completeResponse: (id) =>
      database.transaction(async (tx) => {
        const row = await loadRow(tx, id);
        if (row.status === 'completed') return ok(toRecord(row));
        const definition = await definitionFor(tx, row);
        const answers = requireAnswers(definition, row.answers);
        const visibility = computeVisibility(definition, answers);
        const validation = validateQuestionnaire(
          definition,
          answers,
          { validators, catalogs },
          visibility,
        );
        if (!validation.valid) {
          return err(
            new QuestionnaireError(
              'incomplete',
              `${validation.errors.length} question(s) need attention before this response can be completed.`,
              { answerErrors: validation.errors },
            ),
          );
        }
        const { applicable, inactive } = partitionAnswers(definition, answers, visibility);
        const at = timestamp();
        return ok(
          toRecord(
            await createRepository(tx, responsesTable).update(id, {
              status: 'completed',
              answers: applicable,
              inactiveAnswers: inactive,
              updatedAt: at,
              completedAt: at,
            }),
          ),
        );
      }),

    reopenResponse: (id) =>
      database.transaction(async (tx) => {
        const row = await loadRow(tx, id);
        if (row.status === 'draft') return toRecord(row);
        const record = toRecord(row);
        return toRecord(
          await createRepository(tx, responsesTable).update(id, {
            status: 'draft',
            answers: mergeAnswers(record.answers, record.inactiveAnswers),
            inactiveAnswers: null,
            updatedAt: timestamp(),
            completedAt: null,
          }),
        );
      }),

    exportResponses: (filter) =>
      database.transaction(async (tx) => {
        const responses = await list(tx, filter);
        const definitions = new Map<string, QuestionnaireDefinition>();
        for (const response of responses) {
          const key = definitionKey(response.questionnaireId, response.questionnaireVersion);
          if (!definitions.has(key)) {
            const definition = await loadDefinition(
              tx,
              response.questionnaireId,
              response.questionnaireVersion,
            );
            if (definition !== null) definitions.set(key, definition);
          }
        }
        return {
          format: RESPONSES_EXPORT_FORMAT,
          formatVersion: RESPONSES_EXPORT_FORMAT_VERSION,
          exportedAt: timestamp(),
          definitions: [...definitions.values()],
          responses,
        };
      }),

    importResponses: async (input, { onConflict = 'fail' } = {}) => {
      const fail = (message: string, issues: readonly Issue[] = []) =>
        issues.length > 0
          ? errorWithIssues('invalid_import', `${message}. Nothing was imported`, issues)
          : new QuestionnaireError('invalid_import', `${message}. Nothing was imported.`);

      let data = input;
      if (typeof input === 'string') {
        try {
          data = JSON.parse(input) as unknown;
        } catch {
          throw fail('The file is not valid JSON');
        }
      }
      if (!isPlainObject(data) || data.format !== RESPONSES_EXPORT_FORMAT)
        throw fail('The file is not a SmartSense questionnaire export');
      if (data.formatVersion !== RESPONSES_EXPORT_FORMAT_VERSION) {
        throw fail(`Export format version ${String(data.formatVersion)} is not supported`);
      }
      if (!Array.isArray(data.definitions) || !Array.isArray(data.responses)) {
        throw fail('The export is missing its definitions or responses');
      }

      const issues: Issue[] = [];
      const fileDefinitions = new Map<string, QuestionnaireDefinition>();
      data.definitions.forEach((candidate: unknown, i) => {
        const parsed = parseDefinition(candidate, { validators });
        if (!parsed.ok)
          issues.push({
            path: `definitions[${i}]`,
            message: `is invalid (${parsed.error.message})`,
          });
        else
          fileDefinitions.set(definitionKey(parsed.value.id, parsed.value.version), parsed.value);
      });
      if (issues.length > 0) throw fail('The export contains invalid definitions', issues);

      const responses = data.responses as unknown[];
      const responseKeys = [
        'id',
        'questionnaireId',
        'questionnaireVersion',
        'status',
        'answers',
        'inactiveAnswers',
        'position',
        'createdAt',
        'updatedAt',
        'completedAt',
      ];
      const isTimestamp = (value: unknown) =>
        typeof value === 'string' && !Number.isNaN(Date.parse(value));

      return database.transaction(async (tx) => {
        for (const definition of fileDefinitions.values()) await ensureDefinition(tx, definition);
        const repo = createRepository(tx, responsesTable);
        const rows: ResponseRow[] = [];
        const seen = new Set<string>();
        let skipped = 0;

        for (const [i, candidate] of responses.entries()) {
          const path = `responses[${i}]`;
          if (!isPlainObject(candidate)) {
            issues.push({ path, message: 'must be an object' });
            continue;
          }
          for (const key of Object.keys(candidate)) {
            if (!responseKeys.includes(key))
              issues.push({ path: `${path}.${key}`, message: 'is not a recognized property' });
          }
          const { id, questionnaireId, questionnaireVersion, status, completedAt } = candidate;
          if (typeof id !== 'string' || id.trim() === '' || id.length > 255) {
            issues.push({ path: `${path}.id`, message: 'must be 1-255 characters' });
            continue;
          }
          if (seen.has(id)) {
            issues.push({ path: `${path}.id`, message: 'is duplicated in the file' });
            continue;
          }
          seen.add(id);
          if (status !== 'draft' && status !== 'completed')
            issues.push({ path: `${path}.status`, message: 'must be "draft" or "completed"' });
          if (!isTimestamp(candidate.createdAt))
            issues.push({ path: `${path}.createdAt`, message: 'must be a timestamp' });
          if (!isTimestamp(candidate.updatedAt))
            issues.push({ path: `${path}.updatedAt`, message: 'must be a timestamp' });
          const completed = status === 'completed';
          if (completed ? !isTimestamp(completedAt) : completedAt !== null) {
            issues.push({
              path: `${path}.completedAt`,
              message: completed
                ? 'must be a timestamp for completed responses'
                : 'must be null for drafts',
            });
          }
          if (typeof questionnaireId !== 'string' || !Number.isSafeInteger(questionnaireVersion)) {
            issues.push({ path, message: 'needs questionnaireId and questionnaireVersion' });
            continue;
          }
          const version = questionnaireVersion as number;
          const key = definitionKey(questionnaireId, version);
          const definition =
            fileDefinitions.get(key) ?? (await loadDefinition(tx, questionnaireId, version));
          if (definition === null) {
            issues.push({
              path,
              message: `uses definition ${key}, which is neither in the file nor stored`,
            });
            continue;
          }
          const answers = checkAnswers(definition, candidate.answers, `${path}.answers`);
          const inactive = completed
            ? checkAnswers(
                definition,
                candidate.inactiveAnswers ?? EMPTY_RESPONSE,
                `${path}.inactiveAnswers`,
              )
            : null;
          if (!answers.ok) issues.push(...answers.issues);
          if (inactive !== null && !inactive.ok) issues.push(...inactive.issues);
          if (!answers.ok || (inactive !== null && !inactive.ok)) continue;
          const position = candidate.position ?? null;
          const positionProblem = positionIssue(definition, answers.answers, position);
          if (positionProblem !== null)
            issues.push({ path: `${path}.position`, message: positionProblem });

          if ((await repo.findById(id)) !== null) {
            if (onConflict === 'skip') skipped += 1;
            else issues.push({ path: `${path}.id`, message: 'already exists' });
            continue;
          }
          rows.push({
            id,
            definitionId: key,
            questionnaireId,
            questionnaireVersion: version,
            status: completed ? 'completed' : 'draft',
            answers: answers.answers,
            inactiveAnswers: inactive?.ok === true ? inactive.answers : null,
            position: asPosition(position),
            createdAt: candidate.createdAt as string,
            updatedAt: candidate.updatedAt as string,
            completedAt: completed ? (completedAt as string) : null,
          });
        }

        // Throwing rolls back the definitions saved above as well.
        if (issues.length > 0) throw fail('The export contains invalid responses', issues);
        for (const row of rows) await repo.create(row);
        return { imported: rows.length, skipped };
      });
    },
  };
}

// ---------------------------------------------------------------------------
// Autosave

export interface DraftAutosaveOptions {
  /** Inactivity before saving. Defaults to 800 ms, so typing is not saved per keystroke. */
  readonly delayMs?: number;
  readonly onError?: (error: AppError) => void;
}

/**
 * Debounced saving of one draft, built on the database package's autosave. Snapshots
 * are compared by content, so unchanged answers are not written again. Call `flush()`
 * when leaving the screen or when the app goes to the background.
 */
export function createDraftAutosave(
  store: ResponseStore,
  responseId: string,
  { delayMs = 800, onError }: DraftAutosaveOptions = {},
): Autosave<DraftSnapshot> {
  return createAutosave<DraftSnapshot>({
    delayMs,
    save: async (snapshot) => {
      await store.saveDraft(responseId, snapshot);
    },
    isEqual: (a, b) => canonicalJson(a) === canonicalJson(b),
    ...(onError === undefined ? {} : { onError }),
  });
}
