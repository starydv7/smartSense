import { authors, createTables, note, notes, openTestDatabase } from '../../testing/fixtures';
import type { Database } from '../database';
import { EXPORT_FORMAT, exportEntities, importEntities } from '../exportImport';
import { createRepository } from '../repository';

let source: Database;
let target: Database;

beforeEach(async () => {
  source = await openTestDatabase();
  target = await openTestDatabase();
  await createRepository(source, authors).create({ id: 'a1', name: 'Ada' });
  await createRepository(source, notes).create(
    note({ id: 'n1', authorId: 'a1', title: 'Hello', archived: true, meta: { v: 1 } }),
  );
});

afterEach(async () => {
  await source.close();
  await target.close();
});

const count = async (database: Database, table: 'authors' | 'notes') =>
  (await database.first<{ total: number }>(`SELECT COUNT(*) AS total FROM ${table}`))?.total;

describe('exportEntities', () => {
  it('exports declared fields with format and schema versions, and no engine metadata', async () => {
    const exported = await exportEntities(source, [authors, notes]);
    expect(exported).toEqual({
      format: EXPORT_FORMAT,
      formatVersion: 1,
      schemaVersion: 1,
      exportedAt: expect.any(String),
      entities: {
        authors: [{ id: 'a1', name: 'Ada' }],
        notes: [
          {
            id: 'n1',
            authorId: 'a1',
            title: 'Hello',
            priority: 1,
            score: null,
            archived: true,
            meta: { v: 1 },
          },
        ],
      },
    });
    expect(JSON.stringify(exported)).not.toContain('_smartsense_');
  });
});

describe('importEntities', () => {
  it('round-trips an export through JSON text into another database', async () => {
    const json = JSON.stringify(await exportEntities(source, [authors, notes]));
    // Tables listed child-first: foreign keys are checked at commit, not per row.
    await expect(importEntities(target, [notes, authors], json)).resolves.toEqual({
      imported: { authors: 1, notes: 1 },
    });
    await expect(createRepository(target, notes).findById('n1')).resolves.toMatchObject({
      authorId: 'a1',
      archived: true,
      meta: { v: 1 },
    });
  });

  it.each([
    ['not JSON', '{ broken', 'The import file is not valid JSON. No data was imported.'],
    [
      'another format',
      { format: 'other' },
      'The file is not a SmartSense database export. No data was imported.',
    ],
    [
      'a newer format version',
      { format: EXPORT_FORMAT, formatVersion: 2, schemaVersion: 1, entities: {} },
      'Export format version 2 is not supported. No data was imported.',
    ],
    [
      'a different schema version',
      { format: EXPORT_FORMAT, formatVersion: 1, schemaVersion: 7, entities: {} },
      'The export was created with schema version 7, but this database uses version 1. No data was imported.',
    ],
  ])('rejects %s', async (_label, input, message) => {
    await expect(importEntities(target, [authors, notes], input)).rejects.toMatchObject({
      kind: 'import',
      message,
    });
  });

  it('rejects invalid records with paths and imports nothing', async () => {
    const input = {
      format: EXPORT_FORMAT,
      formatVersion: 1,
      schemaVersion: 1,
      entities: {
        authors: [{ id: 'a1', name: 'Ada' }, { id: 'a1', name: 'Again' }, { id: 'a3' }],
        secrets: [],
      },
    };
    await expect(importEntities(target, [authors], input)).rejects.toMatchObject({
      kind: 'import',
      issues: [
        { path: 'entities.authors[1].id', message: 'is duplicated in the file' },
        { path: 'entities.authors[2].name', message: 'is required' },
        { path: 'entities.secrets', message: 'is not a table that can be imported' },
      ],
    });
    expect(await count(target, 'authors')).toBe(0);
  });

  it('applies all records or none when the database rejects one', async () => {
    await createRepository(target, authors).create({ id: 'existing', name: 'Grace' });
    const input = {
      format: EXPORT_FORMAT,
      formatVersion: 1,
      schemaVersion: 1,
      entities: {
        authors: [
          { id: 'a1', name: 'Ada' },
          { id: 'a2', name: 'Grace' },
        ],
      },
    };
    await expect(importEntities(target, [authors], input)).rejects.toMatchObject({
      kind: 'import',
      constraint: 'unique',
    });
    expect(await count(target, 'authors')).toBe(1);
  });

  it('fails on existing ids by default and overwrites them in replace mode', async () => {
    await createRepository(target, authors).create({ id: 'a1', name: 'Old name' });
    const exported = await exportEntities(source, [authors]);

    await expect(importEntities(target, [authors], exported)).rejects.toMatchObject({
      kind: 'import',
    });
    await expect(
      importEntities(target, [authors], exported, { onConflict: 'replace' }),
    ).resolves.toEqual({
      imported: { authors: 1 },
    });
    await expect(createRepository(target, authors).findById('a1')).resolves.toEqual({
      id: 'a1',
      name: 'Ada',
    });
  });

  it('rolls back an import that leaves a broken foreign key', async () => {
    const input = {
      format: EXPORT_FORMAT,
      formatVersion: 1,
      schemaVersion: createTables.version,
      entities: { notes: [{ ...note({ authorId: 'missing' }), id: 'n9' }] },
    };
    await expect(importEntities(target, [notes], input)).rejects.toMatchObject({
      kind: 'import',
      constraint: 'foreign_key',
    });
    expect(await count(target, 'notes')).toBe(0);
  });
});
