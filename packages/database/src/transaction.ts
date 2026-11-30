import { isAppError } from '@smartsense/core';

import type { RunResult, SqliteConnection, SqlValue } from './driver';
import { DatabaseError, toDatabaseError } from './errors';

/**
 * Executes SQL. Always pass values as `params`; never build SQL from user input.
 * Implemented by `Database` (each call runs on its own) and by the `tx` object passed
 * to `Database.transaction` (calls run inside that transaction).
 */
export interface QueryExecutor {
  /** Runs static, trusted SQL that may contain several statements (e.g. migrations). */
  exec(sql: string): Promise<void>;
  run(sql: string, params?: readonly SqlValue[]): Promise<RunResult>;
  all<T extends object = Record<string, unknown>>(
    sql: string,
    params?: readonly SqlValue[],
  ): Promise<T[]>;
  /** First row, or `null`. Add `LIMIT 1` to the SQL when only one row is needed. */
  first<T extends object = Record<string, unknown>>(
    sql: string,
    params?: readonly SqlValue[],
  ): Promise<T | null>;
  /** Runs one prepared statement for each parameter set. Returns the total rows changed. */
  runBatch(sql: string, paramSets: readonly (readonly SqlValue[])[]): Promise<number>;
}

/**
 * Wraps a connection. `isActive` lets a transaction executor refuse use after the
 * transaction has finished, which would otherwise run outside it.
 */
export function createExecutor(
  connection: SqliteConnection,
  isActive: () => boolean = () => true,
): QueryExecutor {
  const guarded = async <T>(operation: () => Promise<T>): Promise<T> => {
    if (!isActive()) {
      throw new DatabaseError('transaction', 'This transaction has already finished.');
    }
    try {
      return await operation();
    } catch (error) {
      throw toDatabaseError(error);
    }
  };

  const all = <T extends object>(sql: string, params: readonly SqlValue[] = []) =>
    guarded(async () => (await connection.all(sql, params)) as T[]);

  return {
    exec: (sql) => guarded(() => connection.exec(sql)),
    run: (sql, params = []) => guarded(() => connection.run(sql, params)),
    all,
    first: async <T extends object>(sql: string, params: readonly SqlValue[] = []) =>
      (await all<T>(sql, params))[0] ?? null,
    runBatch: (sql, paramSets) =>
      guarded(async () => {
        const statement = await connection.prepare(sql);
        let changes = 0;
        try {
          for (const params of paramSets) {
            changes += (await statement.run(params)).changes;
          }
        } finally {
          await statement.finalize();
        }
        return changes;
      }),
  };
}

/**
 * Runs `work` atomically: commits when it resolves, rolls back when it throws.
 * `BEGIN IMMEDIATE` takes the write lock up front so the transaction cannot fail
 * half-way waiting for it. Application errors (`AppError`) are rethrown unchanged so
 * callers can throw their own errors to abort; anything else becomes a `DatabaseError`.
 * Nested transactions are not supported: inside `work`, use `tx`, not the database.
 */
export async function runTransaction<T>(
  connection: SqliteConnection,
  work: (tx: QueryExecutor) => Promise<T>,
): Promise<T> {
  try {
    await connection.exec('BEGIN IMMEDIATE');
  } catch (error) {
    throw toDatabaseError(error, 'transaction');
  }

  let active = true;
  const tx = createExecutor(connection, () => active);
  try {
    const result = await work(tx);
    await connection.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      await connection.exec('ROLLBACK');
    } catch {
      // SQLite already rolled back (for example after a failed COMMIT); nothing to undo.
    }
    throw isAppError(error) ? error : toDatabaseError(error, 'transaction');
  } finally {
    active = false;
  }
}
