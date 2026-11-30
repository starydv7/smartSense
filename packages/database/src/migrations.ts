import type { Logger } from '@smartsense/types';

import type { SqliteConnection } from './driver';
import { DatabaseError } from './errors';
import { MIGRATIONS_TABLE } from './sql';
import { type QueryExecutor, runTransaction } from './transaction';

/**
 * One schema change. Migrations are applied in ascending `version` order, each in its
 * own transaction, exactly once per database. Never edit or remove a migration after
 * it has shipped; add a new one instead.
 */
export interface Migration {
  /** Positive integer, strictly increasing across the list. */
  readonly version: number;
  readonly name: string;
  up(tx: QueryExecutor): Promise<void>;
}

export interface AppliedMigration {
  readonly version: number;
  readonly name: string;
  readonly appliedAt: string;
}

/** Throws a `migration` error when versions are not positive, unique and ascending. */
export function validateMigrations(migrations: readonly Migration[]): void {
  let previous = 0;
  for (const migration of migrations) {
    if (!Number.isSafeInteger(migration.version) || migration.version <= previous) {
      throw new DatabaseError(
        'migration',
        `Migration versions must be positive integers in ascending order (found ${String(migration.version)} after ${previous}).`,
      );
    }
    if (migration.name.trim() === '') {
      throw new DatabaseError('migration', `Migration ${migration.version} needs a name.`);
    }
    previous = migration.version;
  }
}

export async function readAppliedMigrations(executor: QueryExecutor): Promise<AppliedMigration[]> {
  const rows = await executor.all<{ version: number; name: string; applied_at: string }>(
    `SELECT version, name, applied_at FROM "${MIGRATIONS_TABLE}" ORDER BY version`,
  );
  return rows.map((row) => ({ version: row.version, name: row.name, appliedAt: row.applied_at }));
}

/**
 * Creates the migration history table and applies pending migrations.
 *
 * Safety rules:
 * - A failing migration is rolled back and later migrations do not run. Data from
 *   earlier migrations is kept; nothing is deleted.
 * - A database written by a newer app version (history beyond the known migrations)
 *   is refused rather than modified.
 */
export async function migrate(
  connection: SqliteConnection,
  migrations: readonly Migration[],
  logger?: Logger,
): Promise<void> {
  validateMigrations(migrations);
  await connection.exec(
    `CREATE TABLE IF NOT EXISTS "${MIGRATIONS_TABLE}" (
      version INTEGER PRIMARY KEY NOT NULL CHECK (version > 0),
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    )`,
  );

  const applied = await runTransaction(connection, readAppliedMigrations);
  const appliedVersions = new Set(applied.map((entry) => entry.version));
  const known = new Map(migrations.map((migration) => [migration.version, migration]));
  const latestKnown = migrations.at(-1)?.version ?? 0;
  const latestApplied = applied.at(-1)?.version ?? 0;

  const unknown = applied.find((entry) => !known.has(entry.version));
  if (unknown !== undefined || latestApplied > latestKnown) {
    throw new DatabaseError(
      'migration',
      `The local database uses schema version ${latestApplied}, which this version of the app does not support (latest ${latestKnown}). The data was not changed; update the app to open it.`,
      { details: { schemaVersion: latestApplied, supportedVersion: latestKnown } },
    );
  }

  for (const entry of applied) {
    const migration = known.get(entry.version);
    if (migration !== undefined && migration.name !== entry.name) {
      logger?.warn('Applied migration name differs from its definition', {
        version: entry.version,
      });
    }
  }

  const pending = migrations.filter((migration) => !appliedVersions.has(migration.version));
  const outOfOrder = pending.find((migration) => migration.version < latestApplied);
  if (outOfOrder !== undefined) {
    throw new DatabaseError(
      'migration',
      `Migration ${outOfOrder.version} was added below the current schema version ${latestApplied}. Add new migrations with higher versions.`,
      { details: { version: outOfOrder.version } },
    );
  }

  for (const migration of pending) {
    try {
      await runTransaction(connection, async (tx) => {
        await migration.up(tx);
        await tx.run(
          `INSERT INTO "${MIGRATIONS_TABLE}" (version, name, applied_at) VALUES (?, ?, ?)`,
          [migration.version, migration.name, new Date().toISOString()],
        );
      });
    } catch (error) {
      throw new DatabaseError(
        'migration',
        `Migration ${migration.version} (${migration.name}) failed and was rolled back. Existing data was not changed.`,
        { details: { version: migration.version }, cause: error },
      );
    }
    logger?.info('Database migration applied', {
      version: migration.version,
      name: migration.name,
    });
  }
}
