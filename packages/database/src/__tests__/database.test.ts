import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createTables, openTestDatabase } from '../../testing/fixtures';
import { openNodeSqlite } from '../../testing/nodeSqlite';
import { createDatabase } from '../database';
import { DatabaseError } from '../errors';

describe('database lifecycle', () => {
  it('opens, reports readiness and version, and closes', async () => {
    const database = createDatabase({
      name: 'lifecycle.db',
      openConnection: openNodeSqlite(),
      migrations: [createTables],
    });
    expect(database.status).toBe('closed');

    const opening = database.open();
    expect(database.status).toBe('opening');
    const result = await opening;

    expect(result.ok).toBe(true);
    expect(database.status).toBe('ready');
    const info = await database.getInfo();
    expect(info).toMatchObject({ name: 'lifecycle.db', schemaVersion: 1, latestVersion: 1 });
    expect(info.appliedMigrations).toEqual([
      { version: 1, name: 'create authors and notes', appliedAt: expect.any(String) },
    ]);

    await database.close();
    expect(database.status).toBe('closed');
    await expect(database.run('SELECT 1')).rejects.toMatchObject({ kind: 'not_ready' });
  });

  it('rejects operations before open with a not_ready error', async () => {
    const database = createDatabase({ name: 'x.db', openConnection: openNodeSqlite() });
    await expect(database.all('SELECT 1')).rejects.toBeInstanceOf(DatabaseError);
    await expect(database.getInfo()).rejects.toMatchObject({ kind: 'not_ready' });
  });

  it('shares one open attempt between concurrent callers and reopens cheaply', async () => {
    const opener = jest.fn(openNodeSqlite());
    const database = createDatabase({ name: 'shared.db', openConnection: opener });
    const [first, second] = await Promise.all([database.open(), database.open()]);
    expect(first.ok && second.ok).toBe(true);
    await database.open();
    expect(opener).toHaveBeenCalledTimes(1);
  });

  it('enables foreign key enforcement', async () => {
    const database = await openTestDatabase();
    await expect(database.first('PRAGMA foreign_keys')).resolves.toEqual({ foreign_keys: 1 });
    await expect(
      database.run('INSERT INTO notes (id, author_id, title, priority) VALUES (?, ?, ?, ?)', [
        'n1',
        'missing-author',
        'Orphan',
        1,
      ]),
    ).rejects.toMatchObject({ kind: 'constraint', constraint: 'foreign_key' });
  });

  it('refuses database names that are paths', async () => {
    const database = createDatabase({ name: '../escape.db', openConnection: openNodeSqlite() });
    const result = await database.open();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.kind).toBe('open');
  });

  it('returns a failed result without throwing when the file cannot be opened, and can retry', async () => {
    let attempts = 0;
    const flaky = openNodeSqlite();
    const database = createDatabase({
      name: 'flaky.db',
      openConnection: async (name) => {
        attempts += 1;
        if (attempts === 1) throw new Error('disk I/O error at /data/user/0/secret/path');
        return flaky(name);
      },
    });

    const failed = await database.open();
    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.error.kind).toBe('open');
      expect(failed.error.message).toBe('The local database could not be opened.');
      expect(failed.error.message).not.toContain('/data');
    }
    expect(database.status).toBe('failed');

    await expect(database.open()).resolves.toMatchObject({ ok: true });
    expect(database.status).toBe('ready');
  });

  it('serializes concurrent operations', async () => {
    const database = await openTestDatabase();
    await Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        database.run('INSERT INTO authors (id, name) VALUES (?, ?)', [
          `a${index}`,
          `Author ${index}`,
        ]),
      ),
    );
    await expect(database.first('SELECT COUNT(*) AS total FROM authors')).resolves.toEqual({
      total: 20,
    });
  });
});

describe('offline operation and persistence', () => {
  const originalFetch = globalThis.fetch;
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'smartsense-db-'));
    // Any network access would throw: the engine must never need it.
    globalThis.fetch = jest.fn(() => Promise.reject(new Error('offline')));
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    rmSync(directory, { recursive: true, force: true });
  });

  it('keeps data across a close and reopen of the same file without any network', async () => {
    const file = join(directory, 'persist.db');
    const first = createDatabase({
      name: 'persist.db',
      openConnection: openNodeSqlite(file),
      migrations: [createTables],
    });
    expect((await first.open()).ok).toBe(true);
    await first.run('INSERT INTO authors (id, name) VALUES (?, ?)', ['a1', 'Ada']);
    await first.close();

    const reopened = createDatabase({
      name: 'persist.db',
      openConnection: openNodeSqlite(file),
      migrations: [createTables],
    });
    expect((await reopened.open()).ok).toBe(true);
    await expect(reopened.all('SELECT id, name FROM authors')).resolves.toEqual([
      { id: 'a1', name: 'Ada' },
    ]);
    expect((await reopened.getInfo()).appliedMigrations).toHaveLength(1);
    await reopened.close();

    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});
