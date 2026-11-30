import { AppError, isAppError } from '@smartsense/core';

/**
 * Category of database failure:
 * - `open`: the database could not be opened or configured.
 * - `not_ready`: an operation ran before `open()` succeeded or after `close()`.
 * - `migration`: a schema migration failed or the stored schema is incompatible.
 * - `constraint`: SQLite rejected a write (unique, foreign key, not null, check).
 * - `validation`: a value or query did not pass validation before reaching SQLite.
 * - `not_found`: the requested record does not exist.
 * - `transaction`: a transaction could not complete or was used after it finished.
 * - `import`: import data was invalid or could not be applied.
 * - `query`: any other SQLite failure.
 */
export type DatabaseErrorKind =
  | 'open'
  | 'not_ready'
  | 'migration'
  | 'constraint'
  | 'validation'
  | 'not_found'
  | 'transaction'
  | 'import'
  | 'query';

export type ConstraintKind = 'unique' | 'foreign_key' | 'not_null' | 'check';

/** A problem with one value. `path` names the field; values are never included. */
export interface ValidationIssue {
  readonly path: string;
  readonly message: string;
}

export interface DatabaseErrorOptions {
  readonly issues?: readonly ValidationIssue[];
  readonly constraint?: ConstraintKind;
  readonly details?: Readonly<Record<string, unknown>>;
  readonly cause?: unknown;
}

/**
 * Database failure with a stable `kind`. Messages are written for people and never
 * contain raw SQL, SQLite messages or stored values; the original error is kept as
 * `cause` for debugging.
 */
export class DatabaseError extends AppError {
  readonly kind: DatabaseErrorKind;
  readonly issues: readonly ValidationIssue[];
  readonly constraint: ConstraintKind | undefined;

  constructor(kind: DatabaseErrorKind, message: string, options: DatabaseErrorOptions = {}) {
    const { issues = [], constraint, details, cause } = options;
    super('DATABASE', message, {
      details: {
        kind,
        ...(constraint === undefined ? {} : { constraint }),
        ...(issues.length === 0 ? {} : { issues }),
        ...details,
      },
      cause,
    });
    this.name = 'DatabaseError';
    this.kind = kind;
    this.issues = issues;
    this.constraint = constraint;
  }
}

export function isDatabaseError(value: unknown): value is DatabaseError {
  return value instanceof DatabaseError;
}

const constraintPatterns: readonly (readonly [RegExp, ConstraintKind, string])[] = [
  [
    /UNIQUE constraint failed|PRIMARY KEY/i,
    'unique',
    'A record with the same unique value already exists.',
  ],
  [
    /FOREIGN KEY constraint failed/i,
    'foreign_key',
    'The record refers to data that does not exist, or is still referenced by other data.',
  ],
  [/NOT NULL constraint failed/i, 'not_null', 'A required value is missing.'],
  [/CHECK constraint failed/i, 'check', 'A value is outside the allowed range.'],
];

/**
 * Normalizes any failure into a `DatabaseError`. Existing `DatabaseError`s pass through;
 * SQLite constraint failures are recognized and given a readable message.
 */
export function toDatabaseError(
  error: unknown,
  fallback: DatabaseErrorKind = 'query',
): DatabaseError {
  if (isDatabaseError(error)) return error;
  const raw = error instanceof Error ? error.message : String(error);
  for (const [pattern, constraint, message] of constraintPatterns) {
    if (pattern.test(raw)) {
      return new DatabaseError('constraint', message, { constraint, cause: error });
    }
  }
  if (isAppError(error)) {
    return new DatabaseError(fallback, error.message, { cause: error });
  }
  return new DatabaseError(fallback, 'The local database could not complete the operation.', {
    cause: error,
  });
}
