/** Values that can be bound to SQL parameters. Booleans and JSON are encoded by repositories. */
export type SqlValue = string | number | null | Uint8Array;

export interface RunResult {
  readonly changes: number;
  readonly lastInsertRowId: number;
}

export interface PreparedStatement {
  run(params: readonly SqlValue[]): Promise<RunResult>;
  /** Releases the native statement. Always called, even after a failure. */
  finalize(): Promise<void>;
}

/**
 * Minimal asynchronous SQLite connection. The Expo adapter (`@smartsense/database/expo`)
 * implements it for devices; tests implement it with Node's built-in SQLite.
 */
export interface SqliteConnection {
  /** Runs one or more statements without parameters. Only for trusted, static SQL. */
  exec(sql: string): Promise<void>;
  run(sql: string, params: readonly SqlValue[]): Promise<RunResult>;
  all(sql: string, params: readonly SqlValue[]): Promise<Record<string, unknown>[]>;
  prepare(sql: string): Promise<PreparedStatement>;
  close(): Promise<void>;
}

/** Opens (creating if needed) the database file with the given name. */
export type OpenConnection = (name: string) => Promise<SqliteConnection>;
