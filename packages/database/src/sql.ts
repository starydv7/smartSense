import { DatabaseError } from './errors';

const identifierPattern = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** Prefix of tables owned by the engine. Application tables may not use it. */
export const INTERNAL_TABLE_PREFIX = '_smartsense_';

export const MIGRATIONS_TABLE = `${INTERNAL_TABLE_PREFIX}migrations`;

/**
 * Validates and double-quotes a table or column name. Identifiers come from
 * developer-written definitions, never from user input, but they are still checked
 * because SQLite cannot bind identifiers as parameters.
 */
export function quoteIdentifier(name: string): string {
  if (!identifierPattern.test(name)) {
    throw new DatabaseError('validation', `"${name}" is not a valid table or column name.`);
  }
  return `"${name}"`;
}

/** `?, ?, ?` for `count` parameters. */
export function placeholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ');
}
