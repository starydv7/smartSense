import { err, ok } from '@smartsense/core';
import type { Logger, Result } from '@smartsense/types';

import type { OpenConnection, RunResult, SqliteConnection, SqlValue } from './driver';
import { DatabaseError, toDatabaseError } from './errors';
import {
  type AppliedMigration,
  migrate,
  type Migration,
  readAppliedMigrations,
} from './migrations';
import { createExecutor, type QueryExecutor, runTransaction } from './transaction';

export type DatabaseStatus = 'closed' | 'opening' | 'ready' | 'failed';

export interface DatabaseInfo {
  readonly name: string;
  /** Highest applied migration version; `0` when none have run. */
  readonly schemaVersion: number;
  /** Highest migration version this app defines. Equal to `schemaVersion` once open. */
  readonly latestVersion: number;
  readonly appliedMigrations: readonly AppliedMigration[];
}

export interface DatabaseOptions {
  /** File name inside the app's private storage, e.g. `smartsense.db`. Not a path. */
  readonly name: string;
  readonly openConnection: OpenConnection;
  readonly migrations?: readonly Migration[];
  /** Receives lifecycle events. Record values and SQL parameters are never logged. */
  readonly logger?: Logger;
}

export interface Database extends QueryExecutor {
  readonly name: string;
  readonly status: DatabaseStatus;
  /**
   * Opens the database, enables foreign keys and WAL journaling, and applies pending
   * migrations. Safe to call repeatedly: concurrent calls share one attempt and an open
   * database returns immediately. After a failure the file is left untouched and
   * `open()` may be retried.
   */
  open(): Promise<Result<DatabaseInfo, DatabaseError>>;
  getInfo(): Promise<DatabaseInfo>;
  /** Runs `work` atomically. See {@link runTransaction}. */
  transaction<T>(work: (tx: QueryExecutor) => Promise<T>): Promise<T>;
  /** Waits for queued operations, then closes the connection. */
  close(): Promise<void>;
}

const fileNamePattern = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** Serializes async operations so a transaction never interleaves with other queries. */
function createQueue() {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(operation: () => Promise<T>): Promise<T> => {
    const result = tail.then(operation, operation);
    tail = result.catch(() => undefined);
    return result;
  };
}

/**
 * Creates a database handle. Nothing is opened until `open()` is called, so this can
 * run at module load. Use a single instance per database file for the app's lifetime.
 */
export function createDatabase({
  name,
  openConnection,
  migrations = [],
  logger,
}: DatabaseOptions): Database {
  const enqueue = createQueue();
  let connection: SqliteConnection | null = null;
  let status: DatabaseStatus = 'closed';
  let opening: Promise<Result<DatabaseInfo, DatabaseError>> | null = null;
  const latestVersion = migrations.at(-1)?.version ?? 0;

  const readInfo = async (executor: QueryExecutor): Promise<DatabaseInfo> => {
    const appliedMigrations = await readAppliedMigrations(executor);
    return {
      name,
      schemaVersion: appliedMigrations.at(-1)?.version ?? 0,
      latestVersion,
      appliedMigrations,
    };
  };

  const whenReady = <T>(operation: (open: SqliteConnection) => Promise<T>): Promise<T> =>
    enqueue(async () => {
      if (status !== 'ready' || connection === null) {
        throw new DatabaseError('not_ready', 'The local database is not open yet.');
      }
      return operation(connection);
    });

  const openOnce = async (): Promise<Result<DatabaseInfo, DatabaseError>> => {
    let opened: SqliteConnection | null = null;
    try {
      if (!fileNamePattern.test(name)) {
        throw new DatabaseError('open', 'The database name must be a plain file name.');
      }
      opened = await openConnection(name);
      await opened.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
      await migrate(opened, migrations, logger);
      const info = await readInfo(createExecutor(opened));
      connection = opened;
      status = 'ready';
      logger?.info('Database opened', { schemaVersion: info.schemaVersion });
      return ok(info);
    } catch (error) {
      if (opened !== null) await opened.close().catch(() => undefined);
      status = 'failed';
      const failure =
        error instanceof DatabaseError
          ? error
          : new DatabaseError('open', 'The local database could not be opened.', {
              cause: toDatabaseError(error, 'open'),
            });
      logger?.error('Database failed to open', { kind: failure.kind });
      return err(failure);
    }
  };

  return {
    name,
    get status() {
      return status;
    },
    open() {
      if (status === 'ready') {
        return whenReady((open) => readInfo(createExecutor(open))).then(ok);
      }
      if (opening === null) {
        status = 'opening';
        opening = enqueue(openOnce).finally(() => {
          opening = null;
        });
      }
      return opening;
    },
    getInfo: () => whenReady((open) => readInfo(createExecutor(open))),
    transaction: (work) => whenReady((open) => runTransaction(open, work)),
    close: () =>
      enqueue(async () => {
        const current = connection;
        connection = null;
        status = 'closed';
        if (current !== null) await current.close();
      }),
    exec: (sql: string) => whenReady((open) => createExecutor(open).exec(sql)),
    run: (sql: string, params?: readonly SqlValue[]): Promise<RunResult> =>
      whenReady((open) => createExecutor(open).run(sql, params)),
    all: <T extends object>(sql: string, params?: readonly SqlValue[]) =>
      whenReady((open) => createExecutor(open).all<T>(sql, params)),
    first: <T extends object>(sql: string, params?: readonly SqlValue[]) =>
      whenReady((open) => createExecutor(open).first<T>(sql, params)),
    runBatch: (sql: string, paramSets: readonly (readonly SqlValue[])[]) =>
      whenReady((open) => createExecutor(open).runBatch(sql, paramSets)),
  };
}

/** True for a `Database` (which can start transactions) rather than a transaction's `tx`. */
export function isDatabase(executor: QueryExecutor): executor is Database {
  return typeof (executor as Partial<Database>).transaction === 'function';
}
