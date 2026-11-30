import { openNodeSqlite } from './nodeSqlite';
import { createDatabase, type Database } from '../src/database';
import type { Migration } from '../src/migrations';
import { defineEntity } from '../src/repository';

/** Generic test-only tables. They exist only in tests and model no real domain. */
export interface Author {
  readonly id: string;
  readonly name: string;
}

export interface Note {
  readonly id: string;
  readonly authorId: string | null;
  readonly title: string;
  readonly priority: number;
  readonly score: number | null;
  readonly archived: boolean;
  readonly meta: unknown;
}

export const createTables: Migration = {
  version: 1,
  name: 'create authors and notes',
  async up(tx) {
    await tx.exec(`
      CREATE TABLE authors (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL UNIQUE
      );
      CREATE TABLE notes (
        id TEXT PRIMARY KEY NOT NULL,
        author_id TEXT REFERENCES authors(id) ON DELETE RESTRICT,
        title TEXT NOT NULL,
        priority INTEGER NOT NULL CHECK (priority BETWEEN 0 AND 5),
        score REAL,
        archived INTEGER NOT NULL DEFAULT 0,
        meta TEXT
      );
    `);
  },
};

export const authors = defineEntity<Author>({
  table: 'authors',
  fields: { id: { type: 'text' }, name: { type: 'text' } },
  validate: (author) =>
    author.name.trim() === '' ? [{ path: 'name', message: 'must not be blank' }] : [],
});

export const notes = defineEntity<Note>({
  table: 'notes',
  fields: {
    id: { type: 'text' },
    authorId: { type: 'text', column: 'author_id', nullable: true },
    title: { type: 'text' },
    priority: { type: 'integer' },
    score: { type: 'real', nullable: true },
    archived: { type: 'boolean' },
    meta: { type: 'json', nullable: true },
  },
});

/** Opens an in-memory database with the test tables. */
export async function openTestDatabase(
  migrations: readonly Migration[] = [createTables],
): Promise<Database> {
  const database = createDatabase({
    name: 'test.db',
    openConnection: openNodeSqlite(),
    migrations,
  });
  const result = await database.open();
  if (!result.ok) throw result.error;
  return database;
}

export function note(overrides: Partial<Note> = {}): Omit<Note, 'id'> & { id?: string } {
  return {
    authorId: null,
    title: 'Untitled',
    priority: 1,
    score: null,
    archived: false,
    meta: null,
    ...overrides,
  };
}
