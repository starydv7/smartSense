import { isPlainObject } from '@smartsense/core';

import type { Database } from './database';
import { DatabaseError, isDatabaseError, type ValidationIssue } from './errors';
import { readAppliedMigrations } from './migrations';
import { decodeRow, type Entity, type EntitySchema, validateEntity } from './repository';
import { placeholders, quoteIdentifier } from './sql';

export const EXPORT_FORMAT = 'smartsense.database-export';
export const EXPORT_FORMAT_VERSION = 1;

/**
 * Portable JSON snapshot of selected tables. Contains only the fields declared in the
 * entity definitions; engine metadata such as migration history is never included.
 */
export interface DatabaseExport {
  readonly format: typeof EXPORT_FORMAT;
  readonly formatVersion: typeof EXPORT_FORMAT_VERSION;
  /** Schema version of the database that produced the export. */
  readonly schemaVersion: number;
  readonly exportedAt: string;
  /** Records keyed by table name. */
  readonly entities: Readonly<Record<string, readonly unknown[]>>;
}

export interface ImportOptions {
  /** `fail` (default) aborts on an existing id; `replace` overwrites existing records. */
  readonly onConflict?: 'fail' | 'replace';
}

export interface ImportSummary {
  /** Records written per table. */
  readonly imported: Readonly<Record<string, number>>;
}

// `any` is deliberate: schemas for different entity types are exported together.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySchema = EntitySchema<any>;

const maxReportedIssues = 50;

/** Reads every record of the given tables in one consistent snapshot. */
export function exportEntities(
  database: Database,
  schemas: readonly AnySchema[],
): Promise<DatabaseExport> {
  return database.transaction(async (tx) => {
    const applied = await readAppliedMigrations(tx);
    const entities: Record<string, unknown[]> = {};
    for (const schema of schemas) {
      const rows = await tx.all(
        `SELECT ${schema.columnsSql} FROM ${schema.tableSql} ORDER BY ${quoteIdentifier(
          schema.fields.find((field) => field.name === 'id')?.column ?? 'id',
        )}`,
      );
      entities[schema.table] = rows.map((row) => decodeRow(schema, row));
    }
    return {
      format: EXPORT_FORMAT,
      formatVersion: EXPORT_FORMAT_VERSION,
      schemaVersion: applied.at(-1)?.version ?? 0,
      exportedAt: new Date().toISOString(),
      entities,
    };
  });
}

function importError(message: string, issues: readonly ValidationIssue[] = []): DatabaseError {
  return new DatabaseError('import', `${message} No data was imported.`, {
    issues: issues.slice(0, maxReportedIssues),
  });
}

/**
 * Validates an export (object or JSON text) completely, then writes it in a single
 * transaction: either every record is imported or none is. Foreign keys are checked at
 * commit, so tables may appear in any order.
 */
export async function importEntities(
  database: Database,
  schemas: readonly AnySchema[],
  input: unknown,
  { onConflict = 'fail' }: ImportOptions = {},
): Promise<ImportSummary> {
  let data = input;
  if (typeof input === 'string') {
    try {
      data = JSON.parse(input) as unknown;
    } catch {
      throw importError('The import file is not valid JSON.');
    }
  }

  if (!isPlainObject(data) || data.format !== EXPORT_FORMAT) {
    throw importError('The file is not a SmartSense database export.');
  }
  if (data.formatVersion !== EXPORT_FORMAT_VERSION) {
    throw importError(`Export format version ${String(data.formatVersion)} is not supported.`);
  }
  if (!Number.isSafeInteger(data.schemaVersion) || !isPlainObject(data.entities)) {
    throw importError('The export is missing its schema version or records.');
  }

  const { schemaVersion } = await database.getInfo();
  if (data.schemaVersion !== schemaVersion) {
    throw importError(
      `The export was created with schema version ${String(data.schemaVersion)}, but this database uses version ${schemaVersion}.`,
    );
  }

  const byTable = new Map(schemas.map((schema) => [schema.table, schema]));
  const issues: ValidationIssue[] = [];
  const batches: {
    schema: AnySchema;
    rows: (readonly (string | number | null | Uint8Array)[])[];
  }[] = [];

  for (const [table, records] of Object.entries(data.entities)) {
    const schema = byTable.get(table);
    if (schema === undefined) {
      issues.push({ path: `entities.${table}`, message: 'is not a table that can be imported' });
      continue;
    }
    if (!Array.isArray(records)) {
      issues.push({ path: `entities.${table}`, message: 'must be a list of records' });
      continue;
    }
    const seen = new Set<string>();
    const rows: (string | number | null | Uint8Array)[][] = [];
    records.forEach((record: unknown, index) => {
      const result = validateEntity(schema, record, `entities.${table}[${index}].`);
      if (!result.ok) {
        issues.push(...result.issues);
      } else if (seen.has((result.entity as Entity).id)) {
        issues.push({
          path: `entities.${table}[${index}].id`,
          message: 'is duplicated in the file',
        });
      } else {
        seen.add((result.entity as Entity).id);
        rows.push(result.values);
      }
    });
    batches.push({ schema, rows });
  }

  if (issues.length > 0) throw importError('The import file contains invalid records.', issues);

  try {
    return await database.transaction(async (tx) => {
      await tx.exec('PRAGMA defer_foreign_keys = ON');
      const imported: Record<string, number> = {};
      for (const { schema, rows } of batches) {
        const updates = schema.fields
          .filter((field) => field.name !== 'id')
          .map(
            (field) =>
              `${quoteIdentifier(field.column)} = excluded.${quoteIdentifier(field.column)}`,
          );
        const idColumn = quoteIdentifier(
          schema.fields.find((field) => field.name === 'id')?.column ?? 'id',
        );
        const conflict =
          onConflict === 'replace'
            ? updates.length === 0
              ? ` ON CONFLICT(${idColumn}) DO NOTHING`
              : ` ON CONFLICT(${idColumn}) DO UPDATE SET ${updates.join(', ')}`
            : '';
        await tx.runBatch(
          `INSERT INTO ${schema.tableSql} (${schema.columnsSql}) VALUES (${placeholders(schema.fields.length)})${conflict}`,
          rows,
        );
        imported[schema.table] = rows.length;
      }
      return { imported };
    });
  } catch (error) {
    if (isDatabaseError(error) && error.kind === 'constraint') {
      throw new DatabaseError('import', `${error.message} No data was imported.`, {
        ...(error.constraint === undefined ? {} : { constraint: error.constraint }),
        cause: error,
      });
    }
    throw error;
  }
}
