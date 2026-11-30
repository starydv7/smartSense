import { openDatabaseAsync, type SQLiteBindValue } from 'expo-sqlite';

import type { OpenConnection, RunResult, SqliteConnection, SqlValue } from './driver';

const bind = (params: readonly SqlValue[]): SQLiteBindValue[] => [...params];

const toRunResult = (result: { changes: number; lastInsertRowId: number }): RunResult => ({
  changes: result.changes,
  lastInsertRowId: result.lastInsertRowId,
});

/**
 * Opens a database with Expo SQLite. The file is created in the app's private
 * database directory, which other apps cannot read on a non-rooted device. SQLite
 * files are not encrypted at rest.
 *
 * Imported from `@smartsense/database/expo` so the engine itself never loads native code.
 */
export const openExpoDatabase: OpenConnection = async (name) => {
  const database = await openDatabaseAsync(name);
  const connection: SqliteConnection = {
    exec: (sql) => database.execAsync(sql),
    run: async (sql, params) => toRunResult(await database.runAsync(sql, bind(params))),
    all: (sql, params) => database.getAllAsync<Record<string, unknown>>(sql, bind(params)),
    prepare: async (sql) => {
      const statement = await database.prepareAsync(sql);
      return {
        run: async (params) => toRunResult(await statement.executeAsync(bind(params))),
        finalize: () => statement.finalizeAsync(),
      };
    },
    close: () => database.closeAsync(),
  };
  return connection;
};
