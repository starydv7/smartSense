import type { Database, Migration, QueryExecutor, SqlValue } from '@smartsense/database';

import { computeVisibility, isApplicable } from './conditions';
import {
  type JsonValue,
  type OptionCatalogs,
  type PhotoAnswer,
  type QuestionnaireDefinition,
  type ResponseAnswers,
} from './definition';
import { QuestionnaireError } from './errors';
import { buildPayload, toRecords } from './payload';

// ---------------------------------------------------------------------------
// Submission content

/** A photo to upload with a record. The image stays a local file until it is sent. */
export interface SubmissionAttachment {
  /** Index of the record in {@link Submission.records}. */
  readonly recordIndex: number;
  /** Field that receives the image (the question's `dbKey`). */
  readonly field: string;
  /** Field that receives the MIME type, when the question has a `mimeTypeKey`. */
  readonly mimeTypeField: string | null;
  readonly questionId: string;
  readonly uri: string;
  readonly mimeType: string;
}

export interface Submission {
  /** One flat record per person (or one household record), as the API expects. Photo fields are `null` here. */
  readonly records: readonly Record<string, JsonValue>[];
  readonly attachments: readonly SubmissionAttachment[];
}

export interface SubmissionOptions {
  readonly catalogs?: OptionCatalogs;
  /** Fields added to every record. */
  readonly extra?: Readonly<Record<string, JsonValue>>;
}

/**
 * Builds the records to submit from a response's applicable answers. Photos are not
 * read here: they are listed as attachments and read from disk only when sent, so a
 * large image is never copied into the database.
 */
export async function buildSubmission(
  definition: QuestionnaireDefinition,
  response: ResponseAnswers,
  { catalogs, extra = {} }: SubmissionOptions = {},
): Promise<Submission> {
  const payload = await buildPayload(definition, response, {
    ...(catalogs === undefined ? {} : { catalogs }),
    readPhoto: async () => '',
  });
  const records = toRecords(definition, payload, extra).map((record) => ({ ...record }));
  const visibility = computeVisibility(definition, response);
  const attachments: SubmissionAttachment[] = [];

  definition.sections.forEach((section) => {
    for (const question of section.questions) {
      if (question.type !== 'photo' || question.dbKey === undefined) continue;
      const add = (photo: PhotoAnswer, recordIndex: number) => {
        attachments.push({
          recordIndex,
          field: question.dbKey as string,
          mimeTypeField: question.mimeTypeKey ?? null,
          questionId: question.id,
          uri: photo.uri,
          mimeType: photo.mimeType,
        });
        records[recordIndex] = { ...records[recordIndex], [question.dbKey as string]: null };
      };
      if (section.repeatable === true) {
        response.instances.forEach((instance, index) => {
          const value = instance.answers[question.id];
          if (
            isApplicable(visibility, question.id, instance.id) &&
            typeof value === 'object' &&
            !Array.isArray(value)
          )
            add(value as PhotoAnswer, index);
        });
      } else {
        const value = response.shared[question.id];
        if (
          visibility.shared.has(question.id) &&
          typeof value === 'object' &&
          !Array.isArray(value)
        )
          records.forEach((_, index) => add(value as PhotoAnswer, index));
      }
    }
  });
  return { records, attachments };
}

// ---------------------------------------------------------------------------
// Outbox

/**
 * Creates the outbox table: one row per completed response waiting to be sent. Rows
 * are never deleted by syncing; `synced` rows remain as a record of what was sent.
 */
export function syncOutboxMigration(version: number): Migration {
  return {
    version,
    name: 'create sync outbox table',
    async up(tx) {
      await tx.exec(`
        CREATE TABLE sync_outbox (
          id TEXT PRIMARY KEY NOT NULL,
          response_id TEXT NOT NULL UNIQUE
            REFERENCES questionnaire_responses(id) ON DELETE RESTRICT,
          questionnaire_id TEXT NOT NULL,
          questionnaire_version INTEGER NOT NULL,
          records TEXT NOT NULL,
          attachments TEXT NOT NULL,
          status TEXT NOT NULL CHECK (status IN
            ('pending', 'sending', 'synced', 'failed', 'auth_required', 'rejected')),
          attempts INTEGER NOT NULL DEFAULT 0,
          last_error TEXT,
          next_attempt_at TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          synced_at TEXT
        );
        CREATE INDEX sync_outbox_by_status ON sync_outbox (status, next_attempt_at);
      `);
    },
  };
}

/**
 * - `pending`: waiting to be sent (or to be retried at `nextAttemptAt`).
 * - `sending`: a send is running. Reset to `pending` by `recoverInterrupted` after a crash.
 * - `synced`: the server accepted it.
 * - `failed`: retries ran out; `retry` sends it again.
 * - `auth_required`: the login expired; `retry` after signing in again.
 * - `rejected`: the server refused the content; a person must look at it.
 */
export type OutboxStatus =
  'pending' | 'sending' | 'synced' | 'failed' | 'auth_required' | 'rejected';

export interface OutboxItem {
  /** Idempotency key of the submission. */
  readonly id: string;
  readonly responseId: string;
  readonly questionnaireId: string;
  readonly questionnaireVersion: number;
  /** Records to send. Each has a stable record id under the outbox's `recordIdKey`. */
  readonly records: readonly Record<string, JsonValue>[];
  readonly attachments: readonly SubmissionAttachment[];
  readonly status: OutboxStatus;
  readonly attempts: number;
  /** Last failure message. Transports must not put answer values in it. */
  readonly lastError: string | null;
  readonly nextAttemptAt: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly syncedAt: string | null;
}

/**
 * Why a send failed:
 * - `network`, `timeout`, `server`: temporary; retried with backoff.
 * - `attachment`: a photo could not be read or uploaded; retried with backoff.
 * - `auth`: the login expired; waits for `retry` after signing in.
 * - `rejected`: the server refused the content (validation); waits for a person.
 */
export type SyncFailure = 'network' | 'timeout' | 'server' | 'attachment' | 'auth' | 'rejected';

export type SyncResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly failure: SyncFailure; readonly message: string };

/**
 * Sends one outbox item to the backend. It must send every record with its record id so
 * that a retry after a timeout updates the same rows instead of adding new ones.
 */
export interface SyncTransport {
  send(item: OutboxItem, signal: AbortSignal): Promise<SyncResult>;
}

export interface ProcessSummary {
  readonly attempted: number;
  readonly synced: number;
  readonly failed: number;
}

export interface ProcessOptions {
  /** Per-item time limit. Defaults to 60 s. */
  readonly timeoutMs?: number;
  /** Temporary failures before an item becomes `failed`. Defaults to 5. */
  readonly maxAttempts?: number;
}

export interface Outbox {
  /**
   * Queues a completed response for sending, or updates its queued submission after a
   * correction. Record ids are kept per person (by `codeKey`), so the server updates
   * the same rows. Refused while the item is being sent (`version_conflict`).
   */
  enqueue(input: {
    readonly responseId: string;
    readonly questionnaireId: string;
    readonly questionnaireVersion: number;
    readonly submission: Submission;
  }): Promise<OutboxItem>;
  get(id: string): Promise<OutboxItem | null>;
  getByResponse(responseId: string): Promise<OutboxItem | null>;
  list(status?: OutboxStatus): Promise<OutboxItem[]>;
  /** Puts items left `sending` by a crash back to `pending`. Call once at startup. */
  recoverInterrupted(): Promise<number>;
  /** Sends due items one at a time. Never deletes anything. */
  process(transport: SyncTransport, options?: ProcessOptions): Promise<ProcessSummary>;
  /** Makes a `failed`, `auth_required` or `rejected` item due again now. */
  retry(id: string): Promise<OutboxItem>;
}

export interface OutboxOptions {
  readonly database: Database;
  /** Generates idempotency keys and record ids. */
  readonly generateId: () => string;
  /** Field that carries each record's id. Defaults to `id` (the `survey_rows` upsert key). */
  readonly recordIdKey?: string;
  /** Field that identifies a person's record, to keep its id across corrections. */
  readonly codeKey?: string;
  readonly now?: () => Date;
  /** Delay before retry `attempt` (1-based). Defaults to 30 s doubling, capped at 1 h. */
  readonly backoffMs?: (attempt: number) => number;
}

interface OutboxRow {
  readonly id: string;
  readonly response_id: string;
  readonly questionnaire_id: string;
  readonly questionnaire_version: number;
  readonly records: string;
  readonly attachments: string;
  readonly status: OutboxStatus;
  readonly attempts: number;
  readonly last_error: string | null;
  readonly next_attempt_at: string;
  readonly created_at: string;
  readonly updated_at: string;
  readonly synced_at: string | null;
}

const toItem = (row: OutboxRow): OutboxItem => ({
  id: row.id,
  responseId: row.response_id,
  questionnaireId: row.questionnaire_id,
  questionnaireVersion: row.questionnaire_version,
  records: JSON.parse(row.records) as Record<string, JsonValue>[],
  attachments: JSON.parse(row.attachments) as SubmissionAttachment[],
  status: row.status,
  attempts: row.attempts,
  lastError: row.last_error,
  nextAttemptAt: row.next_attempt_at,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  syncedAt: row.synced_at,
});

const defaultBackoff = (attempt: number) => Math.min(30_000 * 2 ** (attempt - 1), 3_600_000);

/** Local outbox for completed surveys, in the app's SQLite database. Works offline. */
export function createOutbox({
  database,
  generateId,
  recordIdKey = 'id',
  codeKey,
  now = () => new Date(),
  backoffMs = defaultBackoff,
}: OutboxOptions): Outbox {
  const timestamp = () => now().toISOString();
  let running: Promise<ProcessSummary> | null = null;

  const read = async (exec: QueryExecutor, sql: string, params: SqlValue[]) => {
    const row = await exec.first<OutboxRow>(sql, params);
    return row === null ? null : toItem(row);
  };
  const byId = (exec: QueryExecutor, id: string) =>
    read(exec, 'SELECT * FROM sync_outbox WHERE id = ? LIMIT 1', [id]);
  const byResponse = (exec: QueryExecutor, responseId: string) =>
    read(exec, 'SELECT * FROM sync_outbox WHERE response_id = ? LIMIT 1', [responseId]);

  const recordKey = (record: Record<string, JsonValue>, index: number) => {
    const code = codeKey === undefined ? undefined : record[codeKey];
    return typeof code === 'string' ? `code:${code}` : `index:${index}`;
  };

  const update = async (
    exec: QueryExecutor,
    id: string,
    changes: {
      status: OutboxStatus;
      attempts?: number;
      lastError?: string | null;
      nextAttemptAt?: string;
      syncedAt?: string | null;
    },
  ) => {
    const current = await byId(exec, id);
    if (current === null) throw new QuestionnaireError('not_found', `No outbox item "${id}".`);
    await exec.run(
      `UPDATE sync_outbox SET status = ?, attempts = ?, last_error = ?, next_attempt_at = ?,
         synced_at = ?, updated_at = ? WHERE id = ?`,
      [
        changes.status,
        changes.attempts ?? current.attempts,
        changes.lastError === undefined ? current.lastError : changes.lastError,
        changes.nextAttemptAt ?? current.nextAttemptAt,
        changes.syncedAt === undefined ? current.syncedAt : changes.syncedAt,
        timestamp(),
        id,
      ],
    );
  };

  const sendOne = async (
    transport: SyncTransport,
    item: OutboxItem,
    timeoutMs: number,
  ): Promise<SyncResult> => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<SyncResult>((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        resolve({ ok: false, failure: 'timeout', message: 'The server did not answer in time.' });
      }, timeoutMs);
    });
    try {
      return await Promise.race([transport.send(item, controller.signal), timeout]);
    } catch {
      return { ok: false, failure: 'network', message: 'The request could not be sent.' };
    } finally {
      clearTimeout(timer);
    }
  };

  const runProcess = async (
    transport: SyncTransport,
    { timeoutMs = 60_000, maxAttempts = 5 }: ProcessOptions,
  ): Promise<ProcessSummary> => {
    const due = (
      await database.all<OutboxRow>(
        `SELECT * FROM sync_outbox WHERE status = 'pending' AND next_attempt_at <= ?
         ORDER BY created_at`,
        [timestamp()],
      )
    ).map(toItem);
    let synced = 0;
    let failed = 0;
    for (const item of due) {
      await database.transaction((tx) => update(tx, item.id, { status: 'sending' }));
      const result = await sendOne(transport, { ...item, status: 'sending' }, timeoutMs);
      const attempts = item.attempts + 1;
      if (result.ok) {
        synced += 1;
        await database.transaction((tx) =>
          update(tx, item.id, {
            status: 'synced',
            attempts,
            lastError: null,
            syncedAt: timestamp(),
          }),
        );
        continue;
      }
      failed += 1;
      const waiting =
        result.failure === 'auth'
          ? 'auth_required'
          : result.failure === 'rejected'
            ? 'rejected'
            : attempts >= maxAttempts
              ? 'failed'
              : 'pending';
      await database.transaction((tx) =>
        update(tx, item.id, {
          status: waiting,
          attempts,
          lastError: `${result.failure}: ${result.message}`,
          nextAttemptAt: new Date(now().getTime() + backoffMs(attempts)).toISOString(),
        }),
      );
    }
    return { attempted: due.length, synced, failed };
  };

  return {
    enqueue: ({ responseId, questionnaireId, questionnaireVersion, submission }) =>
      database.transaction(async (tx) => {
        const existing = await byResponse(tx, responseId);
        if (existing?.status === 'sending') {
          throw new QuestionnaireError(
            'version_conflict',
            'This survey is being sent right now. Try again when sending finishes.',
          );
        }
        const known = new Map<string, JsonValue>();
        existing?.records.forEach((record, index) => {
          const id = record[recordIdKey];
          if (id !== undefined) known.set(recordKey(record, index), id);
        });
        const records = submission.records.map((record, index) => ({
          ...record,
          [recordIdKey]: known.get(recordKey(record, index)) ?? generateId(),
        }));
        const at = timestamp();
        if (existing === null) {
          const id = generateId();
          await tx.run(
            `INSERT INTO sync_outbox (id, response_id, questionnaire_id, questionnaire_version,
               records, attachments, status, attempts, last_error, next_attempt_at, created_at,
               updated_at, synced_at)
             VALUES (?, ?, ?, ?, ?, ?, 'pending', 0, NULL, ?, ?, ?, NULL)`,
            [
              id,
              responseId,
              questionnaireId,
              questionnaireVersion,
              JSON.stringify(records),
              JSON.stringify(submission.attachments),
              at,
              at,
              at,
            ],
          );
          return (await byId(tx, id)) as OutboxItem;
        }
        await tx.run(
          `UPDATE sync_outbox SET records = ?, attachments = ?, questionnaire_version = ?,
             status = 'pending', attempts = 0, last_error = NULL, next_attempt_at = ?,
             updated_at = ?, synced_at = NULL WHERE id = ?`,
          [
            JSON.stringify(records),
            JSON.stringify(submission.attachments),
            questionnaireVersion,
            at,
            at,
            existing.id,
          ],
        );
        return (await byId(tx, existing.id)) as OutboxItem;
      }),

    get: (id) => byId(database, id),
    getByResponse: (responseId) => byResponse(database, responseId),
    list: async (status) =>
      (status === undefined
        ? await database.all<OutboxRow>('SELECT * FROM sync_outbox ORDER BY created_at')
        : await database.all<OutboxRow>(
            'SELECT * FROM sync_outbox WHERE status = ? ORDER BY created_at',
            [status],
          )
      ).map(toItem),

    recoverInterrupted: async () =>
      (
        await database.run(
          `UPDATE sync_outbox SET status = 'pending', updated_at = ? WHERE status = 'sending'`,
          [timestamp()],
        )
      ).changes,

    process(transport, options = {}) {
      // One run at a time, so an item is never sent twice in parallel.
      running ??= runProcess(transport, options).finally(() => {
        running = null;
      });
      return running;
    },

    retry: (id) =>
      database.transaction(async (tx) => {
        const item = await byId(tx, id);
        if (item === null) throw new QuestionnaireError('not_found', `No outbox item "${id}".`);
        if (item.status === 'pending' || item.status === 'sending' || item.status === 'synced')
          return item;
        await update(tx, id, { status: 'pending', attempts: 0, nextAttemptAt: timestamp() });
        return (await byId(tx, id)) as OutboxItem;
      }),
  };
}
