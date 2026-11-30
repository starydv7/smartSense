import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

import type { OpenConnection, RunResult, SqlValue } from '../src/driver';

const bind = (params: readonly SqlValue[]) => params as SQLInputValue[];

const toRunResult = (result: {
  changes: number | bigint;
  lastInsertRowid: number | bigint;
}): RunResult => ({
  changes: Number(result.changes),
  lastInsertRowId: Number(result.lastInsertRowid),
});

/**
 * Test driver backed by Node's built-in SQLite, a real SQLite engine. `location` is
 * `:memory:` (default) or a file path; the database name passed by the engine is ignored.
 * Each call to the returned opener creates a new connection.
 */
export function openNodeSqlite(location = ':memory:'): OpenConnection {
  return async () => {
    const database = new DatabaseSync(location);
    return {
      exec: async (sql) => {
        database.exec(sql);
      },
      run: async (sql, params) => toRunResult(database.prepare(sql).run(...bind(params))),
      all: async (sql, params) =>
        database.prepare(sql).all(...bind(params)) as Record<string, unknown>[],
      prepare: async (sql) => {
        const statement = database.prepare(sql);
        return {
          run: async (params) => toRunResult(statement.run(...bind(params))),
          // node:sqlite finalizes statements when they are garbage-collected.
          finalize: async () => undefined,
        };
      },
      close: async () => {
        database.close();
      },
    };
  };
}
