import { isPlainObject } from '@smartsense/core';

import { isDatabase } from './database';
import type { SqlValue } from './driver';
import { DatabaseError, type ValidationIssue } from './errors';
import { INTERNAL_TABLE_PREFIX, placeholders, quoteIdentifier } from './sql';
import type { QueryExecutor } from './transaction';

/**
 * Storage type of a field.
 * `text` -> string, `integer` -> safe integer, `real` -> finite number,
 * `boolean` -> boolean (stored as 0/1), `json` -> any JSON value (stored as text).
 */
export type FieldType = 'text' | 'integer' | 'real' | 'boolean' | 'json';

export interface FieldSpec {
  readonly type: FieldType;
  /** Column name when it differs from the field name. */
  readonly column?: string;
  /** Allows `null`. Declare the field as `X | null` in the entity type. */
  readonly nullable?: boolean;
}

/** Every stored record has a string primary key named `id`. */
export interface Entity {
  readonly id: string;
}

export interface EntityDefinition<T extends Entity> {
  /** Table created by a migration. Must not start with `_smartsense_` or `sqlite_`. */
  readonly table: string;
  readonly fields: { readonly [K in keyof T]-?: FieldSpec };
  /** Extra, app-specific rules run after type checks. Return an empty list when valid. */
  readonly validate?: (entity: T) => readonly ValidationIssue[];
  /** Generates ids for `create` when none is given. Defaults to `crypto.randomUUID`. */
  readonly generateId?: () => string;
}

interface CompiledField {
  readonly name: string;
  readonly column: string;
  readonly spec: FieldSpec;
}

/** A validated entity definition with precomputed SQL fragments. Create with `defineEntity`. */
export interface EntitySchema<T extends Entity> {
  readonly table: string;
  readonly fields: readonly CompiledField[];
  readonly definition: EntityDefinition<T>;
  /** `"table"` */
  readonly tableSql: string;
  /** `"col_a", "col_b"` */
  readonly columnsSql: string;
}

const maxIdLength = 255;
const maxPageSize = 1000;

/** Validates a definition once, up front, so mistakes fail at startup rather than mid-query. */
export function defineEntity<T extends Entity>(definition: EntityDefinition<T>): EntitySchema<T> {
  const tableSql = quoteIdentifier(definition.table);
  const lowered = definition.table.toLowerCase();
  if (lowered.startsWith(INTERNAL_TABLE_PREFIX) || lowered.startsWith('sqlite_')) {
    throw new DatabaseError('validation', `Table name "${definition.table}" is reserved.`);
  }
  const fields = Object.entries<FieldSpec>(definition.fields).map(([name, spec]) => ({
    name,
    column: spec.column ?? name,
    spec,
  }));
  const id = fields.find((field) => field.name === 'id');
  if (id === undefined || id.spec.type !== 'text' || id.spec.nullable === true) {
    throw new DatabaseError(
      'validation',
      `"${definition.table}" needs a non-null text "id" field.`,
    );
  }
  const columns = fields.map((field) => quoteIdentifier(field.column));
  if (new Set(columns).size !== columns.length) {
    throw new DatabaseError(
      'validation',
      `"${definition.table}" maps two fields to the same column.`,
    );
  }
  return Object.freeze({
    table: definition.table,
    fields,
    definition,
    tableSql,
    columnsSql: columns.join(', '),
  });
}

// ---------------------------------------------------------------------------
// Encoding and validation

type Encoded =
  | { readonly ok: true; readonly value: SqlValue }
  | { readonly ok: false; readonly message: string };

function encodeValue(spec: FieldSpec, value: unknown): Encoded {
  if (value === null || value === undefined) {
    return spec.nullable === true
      ? { ok: true, value: null }
      : { ok: false, message: 'is required' };
  }
  switch (spec.type) {
    case 'text':
      return typeof value === 'string'
        ? { ok: true, value }
        : { ok: false, message: 'must be text' };
    case 'integer':
      return Number.isSafeInteger(value)
        ? { ok: true, value: value as number }
        : { ok: false, message: 'must be a whole number' };
    case 'real':
      return typeof value === 'number' && Number.isFinite(value)
        ? { ok: true, value }
        : { ok: false, message: 'must be a finite number' };
    case 'boolean':
      return typeof value === 'boolean'
        ? { ok: true, value: value ? 1 : 0 }
        : { ok: false, message: 'must be true or false' };
    case 'json': {
      let json: string | undefined;
      try {
        json = JSON.stringify(value);
      } catch {
        json = undefined;
      }
      return json === undefined
        ? { ok: false, message: 'must be JSON-serializable' }
        : { ok: true, value: json };
    }
  }
}

function decodeValue(field: CompiledField, raw: unknown): unknown {
  if (raw === null || raw === undefined) return null;
  switch (field.spec.type) {
    case 'boolean':
      return raw === 1 || raw === true;
    case 'json':
      try {
        return JSON.parse(String(raw));
      } catch (cause) {
        throw new DatabaseError('query', `Stored data for "${field.name}" is not valid JSON.`, {
          cause,
        });
      }
    default:
      return raw;
  }
}

/**
 * Checks that `candidate` is a complete, well-typed entity. Returns the encoded column
 * values in field order, or every problem found. `pathPrefix` is prepended to issue paths.
 */
export function validateEntity<T extends Entity>(
  schema: EntitySchema<T>,
  candidate: unknown,
  pathPrefix = '',
):
  | { readonly ok: true; readonly entity: T; readonly values: SqlValue[] }
  | { readonly ok: false; readonly issues: ValidationIssue[] } {
  if (!isPlainObject(candidate)) {
    return {
      ok: false,
      issues: [{ path: pathPrefix || '(record)', message: 'must be an object' }],
    };
  }
  const issues: ValidationIssue[] = [];
  const known = new Set(schema.fields.map((field) => field.name));
  for (const key of Object.keys(candidate)) {
    if (!known.has(key))
      issues.push({ path: `${pathPrefix}${key}`, message: 'is not a known field' });
  }

  const values: SqlValue[] = [];
  const entity: Record<string, unknown> = {};
  for (const field of schema.fields) {
    const raw = candidate[field.name];
    const encoded = encodeValue(field.spec, raw);
    if (!encoded.ok) {
      issues.push({ path: `${pathPrefix}${field.name}`, message: encoded.message });
      continue;
    }
    if (
      field.name === 'id' &&
      (typeof raw !== 'string' || raw.trim() === '' || raw.length > maxIdLength)
    ) {
      issues.push({ path: `${pathPrefix}id`, message: `must be 1-${maxIdLength} characters` });
      continue;
    }
    values.push(encoded.value);
    entity[field.name] = raw ?? null;
  }

  if (issues.length === 0 && schema.definition.validate !== undefined) {
    for (const issue of schema.definition.validate(entity as unknown as T)) {
      issues.push({ path: `${pathPrefix}${issue.path}`, message: issue.message });
    }
  }
  return issues.length === 0
    ? { ok: true, entity: entity as unknown as T, values }
    : { ok: false, issues };
}

export function decodeRow<T extends Entity>(
  schema: EntitySchema<T>,
  row: Record<string, unknown>,
): T {
  const entity: Record<string, unknown> = {};
  for (const field of schema.fields) {
    entity[field.name] = decodeValue(field, row[field.column]);
  }
  return entity as unknown as T;
}

function invalid(table: string, issues: readonly ValidationIssue[]): DatabaseError {
  const summary = issues
    .slice(0, 3)
    .map((issue) => `${issue.path} ${issue.message}`)
    .join('; ');
  return new DatabaseError('validation', `Invalid ${table} record: ${summary}.`, { issues });
}

// ---------------------------------------------------------------------------
// Queries

/** Equality (a value or `null`) or an operator object. JSON fields cannot be filtered. */
export type FieldFilter<V> =
  | V
  | null
  | {
      readonly eq?: V;
      readonly ne?: V | null;
      readonly gt?: V;
      readonly gte?: V;
      readonly lt?: V;
      readonly lte?: V;
      readonly in?: readonly V[];
      /** SQL LIKE pattern (`%` and `_` wildcards). Text fields only. */
      readonly like?: string;
    };

export type Where<T> = { readonly [K in keyof T]?: FieldFilter<NonNullable<T[K]>> };

export interface OrderBy<T> {
  readonly field: keyof T & string;
  readonly direction?: 'asc' | 'desc';
}

export interface ListQuery<T> {
  readonly where?: Where<T>;
  /** Results are always ordered by `id` last, so ordering is stable. */
  readonly orderBy?: readonly OrderBy<T>[];
  readonly limit?: number;
  readonly offset?: number;
}

export interface PageQuery<T> {
  readonly where?: Where<T>;
  readonly orderBy?: readonly OrderBy<T>[];
  /** 1-based. Defaults to 1. */
  readonly page?: number;
  /** Defaults to 20. Maximum 1000. */
  readonly pageSize?: number;
}

export interface Page<T> {
  readonly items: readonly T[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly pageCount: number;
  readonly hasNextPage: boolean;
}

const comparison = { eq: '=', ne: '!=', gt: '>', gte: '>=', lt: '<', lte: '<=' } as const;
const maxInValues = 1000;

function fieldNamed<T extends Entity>(schema: EntitySchema<T>, name: string): CompiledField {
  const field = schema.fields.find((candidate) => candidate.name === name);
  if (field === undefined) {
    throw new DatabaseError('validation', `"${name}" is not a field of ${schema.table}.`);
  }
  return field;
}

function encodeFilterValue(field: CompiledField, value: unknown): SqlValue {
  const encoded = encodeValue({ ...field.spec, nullable: false }, value);
  if (!encoded.ok) {
    throw new DatabaseError('validation', `Filter value for "${field.name}" ${encoded.message}.`, {
      issues: [{ path: field.name, message: encoded.message }],
    });
  }
  return encoded.value;
}

function buildWhere<T extends Entity>(
  schema: EntitySchema<T>,
  where: Where<T> | undefined,
): { readonly sql: string; readonly params: SqlValue[] } {
  const clauses: string[] = [];
  const params: SqlValue[] = [];

  for (const [name, filter] of Object.entries(where ?? {})) {
    if (filter === undefined) continue;
    const field = fieldNamed(schema, name);
    if (field.spec.type === 'json') {
      throw new DatabaseError('validation', `JSON field "${name}" cannot be used in filters.`);
    }
    const column = quoteIdentifier(field.column);

    if (filter === null) {
      clauses.push(`${column} IS NULL`);
      continue;
    }
    if (!isPlainObject(filter)) {
      clauses.push(`${column} = ?`);
      params.push(encodeFilterValue(field, filter));
      continue;
    }

    for (const [operator, operand] of Object.entries(filter)) {
      if (operand === undefined) continue;
      if (operator === 'ne' && operand === null) {
        clauses.push(`${column} IS NOT NULL`);
      } else if (operator in comparison) {
        clauses.push(`${column} ${comparison[operator as keyof typeof comparison]} ?`);
        params.push(encodeFilterValue(field, operand));
      } else if (operator === 'in') {
        if (!Array.isArray(operand) || operand.length > maxInValues) {
          throw new DatabaseError(
            'validation',
            `"in" for "${name}" needs a list of up to ${maxInValues} values.`,
          );
        }
        if (operand.length === 0) {
          clauses.push('0 = 1');
        } else {
          clauses.push(`${column} IN (${placeholders(operand.length)})`);
          params.push(...operand.map((value: unknown) => encodeFilterValue(field, value)));
        }
      } else if (operator === 'like') {
        if (field.spec.type !== 'text' || typeof operand !== 'string') {
          throw new DatabaseError(
            'validation',
            `"like" needs a text field and a text pattern ("${name}").`,
          );
        }
        clauses.push(`${column} LIKE ?`);
        params.push(operand);
      } else {
        throw new DatabaseError(
          'validation',
          `Unknown filter operator "${operator}" for "${name}".`,
        );
      }
    }
  }
  return { sql: clauses.length === 0 ? '' : ` WHERE ${clauses.join(' AND ')}`, params };
}

function buildOrderBy<T extends Entity>(
  schema: EntitySchema<T>,
  orderBy: readonly OrderBy<T>[] = [],
): string {
  const terms = orderBy.map(({ field: name, direction = 'asc' }) => {
    if (direction !== 'asc' && direction !== 'desc') {
      throw new DatabaseError('validation', `Sort direction must be "asc" or "desc".`);
    }
    return `${quoteIdentifier(fieldNamed(schema, name).column)} ${direction.toUpperCase()}`;
  });
  if (!orderBy.some((term) => term.field === 'id'))
    terms.push(`${quoteIdentifier(fieldNamed(schema, 'id').column)} ASC`);
  return ` ORDER BY ${terms.join(', ')}`;
}

function checkCount(
  label: string,
  value: number,
  min: number,
  max = Number.MAX_SAFE_INTEGER,
): number {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new DatabaseError('validation', `${label} must be a whole number from ${min} to ${max}.`);
  }
  return value;
}

// ---------------------------------------------------------------------------
// Repository

/** Input for `create`. `id` is generated when omitted. */
export type NewEntity<T extends Entity> = Omit<T, 'id'> & { readonly id?: string };

export interface Repository<T extends Entity> {
  /** Validates and inserts. Throws `validation` or `constraint` errors. */
  create(input: NewEntity<T>): Promise<T>;
  findById(id: string): Promise<T | null>;
  list(query?: ListQuery<T>): Promise<T[]>;
  count(where?: Where<T>): Promise<number>;
  page(query?: PageQuery<T>): Promise<Page<T>>;
  /** Applies `changes` to the stored record. Throws `not_found` when it does not exist. */
  update(id: string, changes: Partial<Omit<T, 'id'>>): Promise<T>;
  /** Returns `false` when no record had that id. */
  delete(id: string): Promise<boolean>;
}

function defaultId(): string {
  const randomUUID = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto?.randomUUID;
  if (typeof randomUUID !== 'function') {
    throw new DatabaseError(
      'validation',
      'No id generator is available. Pass an id or provide generateId in the entity definition.',
    );
  }
  return randomUUID.call((globalThis as { crypto?: object }).crypto);
}

/**
 * Typed CRUD access to one table. Pass the `Database` for standalone calls, or the
 * `tx` from `database.transaction` to include calls in a transaction. Multi-step
 * methods (`update`, `page`) run in their own transaction when given a `Database`.
 */
export function createRepository<T extends Entity>(
  executor: QueryExecutor,
  schema: EntitySchema<T>,
): Repository<T> {
  const { tableSql, columnsSql } = schema;
  const idColumn = quoteIdentifier(fieldNamed(schema, 'id').column);
  const atomic = <R>(work: (exec: QueryExecutor) => Promise<R>): Promise<R> =>
    isDatabase(executor) ? executor.transaction(work) : work(executor);

  const findById = async (exec: QueryExecutor, id: string): Promise<T | null> => {
    const row = await exec.first(
      `SELECT ${columnsSql} FROM ${tableSql} WHERE ${idColumn} = ? LIMIT 1`,
      [id],
    );
    return row === null ? null : decodeRow(schema, row);
  };

  const list = async (exec: QueryExecutor, query: ListQuery<T> = {}): Promise<T[]> => {
    const where = buildWhere(schema, query.where);
    const params = [...where.params];
    let sql = `SELECT ${columnsSql} FROM ${tableSql}${where.sql}${buildOrderBy(schema, query.orderBy)}`;
    if (query.limit !== undefined || query.offset !== undefined) {
      sql += ' LIMIT ? OFFSET ?';
      params.push(
        query.limit === undefined ? -1 : checkCount('limit', query.limit, 1, maxPageSize),
        checkCount('offset', query.offset ?? 0, 0),
      );
    }
    return (await exec.all(sql, params)).map((row) => decodeRow(schema, row));
  };

  const count = async (exec: QueryExecutor, whereFilter?: Where<T>): Promise<number> => {
    const where = buildWhere(schema, whereFilter);
    const row = await exec.first<{ total: number }>(
      `SELECT COUNT(*) AS total FROM ${tableSql}${where.sql}`,
      where.params,
    );
    return row?.total ?? 0;
  };

  return {
    async create(input) {
      const candidate = { ...input, id: input.id ?? (schema.definition.generateId ?? defaultId)() };
      const result = validateEntity(schema, candidate);
      if (!result.ok) throw invalid(schema.table, result.issues);
      await executor.run(
        `INSERT INTO ${tableSql} (${columnsSql}) VALUES (${placeholders(schema.fields.length)})`,
        result.values,
      );
      return result.entity;
    },

    findById: (id) => findById(executor, id),
    list: (query) => list(executor, query),
    count: (where) => count(executor, where),

    page: (query = {}) =>
      atomic(async (exec) => {
        const page = checkCount('page', query.page ?? 1, 1);
        const pageSize = checkCount('pageSize', query.pageSize ?? 20, 1, maxPageSize);
        const total = await count(exec, query.where);
        const items = await list(exec, {
          ...(query.where === undefined ? {} : { where: query.where }),
          ...(query.orderBy === undefined ? {} : { orderBy: query.orderBy }),
          limit: pageSize,
          offset: (page - 1) * pageSize,
        });
        const pageCount = Math.ceil(total / pageSize);
        return { items, page, pageSize, total, pageCount, hasNextPage: page < pageCount };
      }),

    update: (id, changes) =>
      atomic(async (exec) => {
        if ('id' in changes && (changes as { id?: unknown }).id !== id) {
          throw invalid(schema.table, [{ path: 'id', message: 'cannot be changed' }]);
        }
        const current = await findById(exec, id);
        if (current === null) {
          throw new DatabaseError('not_found', `No ${schema.table} record exists with that id.`);
        }
        const result = validateEntity(schema, { ...current, ...changes, id });
        if (!result.ok) throw invalid(schema.table, result.issues);
        const assignments = schema.fields
          .filter((field) => field.name !== 'id')
          .map((field) => `${quoteIdentifier(field.column)} = ?`)
          .join(', ');
        const values = schema.fields
          .map((field, index) => ({ field, value: result.values[index] ?? null }))
          .filter(({ field }) => field.name !== 'id')
          .map(({ value }) => value);
        if (assignments !== '') {
          await exec.run(`UPDATE ${tableSql} SET ${assignments} WHERE ${idColumn} = ?`, [
            ...values,
            id,
          ]);
        }
        return result.entity;
      }),

    async delete(id) {
      const { changes } = await executor.run(`DELETE FROM ${tableSql} WHERE ${idColumn} = ?`, [id]);
      return changes > 0;
    },
  };
}
