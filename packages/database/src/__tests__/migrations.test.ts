import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createTables } from '../../testing/fixtures';
import { openNodeSqlite } from '../../testing/nodeSqlite';
import { createDatabase } from '../database';
import type { Migration } from '../migrations';

const addEmail: Migration = {
  version: 2,
  name: 'add author email',
  async up(tx) {
    await tx.exec('ALTER TABLE authors ADD COLUMN email TEXT');
    await tx.run("UPDATE authors SET email = lower(name) || '@example.invalid'");
  },
};

let directory: string;
let file: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'smartsense-migrations-'));
  file = join(directory, 'app.db');
});

afterEach(() => rmSync(directory, { recursive: true, force: true }));

async function openWith(migrations: readonly Migration[]) {
  const database = createDatabase({
    name: 'app.db',
    openConnection: openNodeSqlite(file),
    migrations,
  });
  return { database, result: await database.open() };
}

describe('migrations', () => {
  it('creates only the internal history table when there are no migrations', async () => {
    const { database, result } = await openWith([]);
    expect(result).toMatchObject({ ok: true, value: { schemaVersion: 0, latestVersion: 0 } });
    const tables = await database.all<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    );
    expect(tables.map((table) => table.name)).toEqual(['_smartsense_migrations']);
    await database.close();
  });

  it('upgrades an existing database and preserves its data', async () => {
    const v1 = await openWith([createTables]);
    await v1.database.run('INSERT INTO authors (id, name) VALUES (?, ?)', ['a1', 'Ada']);
    await v1.database.close();

    const v2 = await openWith([createTables, addEmail]);
    expect(v2.result).toMatchObject({ ok: true, value: { schemaVersion: 2 } });
    await expect(v2.database.all('SELECT id, name, email FROM authors')).resolves.toEqual([
      { id: 'a1', name: 'Ada', email: 'ada@example.invalid' },
    ]);
    await v2.database.close();
  });

  it('never runs an applied migration again', async () => {
    const up = jest.fn(createTables.up);
    const tracked: Migration = { ...createTables, up };
    await (await openWith([tracked])).database.close();
    await (await openWith([tracked])).database.close();
    expect(up).toHaveBeenCalledTimes(1);
  });

  it('rolls back a failing migration, keeps earlier data, and stops', async () => {
    const v1 = await openWith([createTables]);
    await v1.database.run('INSERT INTO authors (id, name) VALUES (?, ?)', ['a1', 'Ada']);
    await v1.database.close();

    const broken: Migration = {
      version: 2,
      name: 'broken',
      async up(tx) {
        await tx.exec('CREATE TABLE half_done (id TEXT PRIMARY KEY)');
        await tx.exec('THIS IS NOT SQL');
      },
    };
    const later = { version: 3, name: 'later', up: jest.fn(async () => undefined) };
    const failed = await openWith([createTables, broken, later]);

    expect(failed.result.ok).toBe(false);
    if (!failed.result.ok) {
      expect(failed.result.error.kind).toBe('migration');
      expect(failed.result.error.message).toBe(
        'Migration 2 (broken) failed and was rolled back. Existing data was not changed.',
      );
    }
    expect(failed.database.status).toBe('failed');
    expect(later.up).not.toHaveBeenCalled();

    // A fixed release then opens normally with the original data intact.
    const fixed = await openWith([createTables, addEmail]);
    expect(fixed.result).toMatchObject({ ok: true, value: { schemaVersion: 2 } });
    await expect(
      fixed.database.all("SELECT name FROM sqlite_master WHERE name = 'half_done'"),
    ).resolves.toEqual([]);
    await expect(fixed.database.all('SELECT id FROM authors')).resolves.toEqual([{ id: 'a1' }]);
    await fixed.database.close();
  });

  it('refuses to open a database written by a newer app version without changing it', async () => {
    await (await openWith([createTables, addEmail])).database.close();

    const older = await openWith([createTables]);
    expect(older.result.ok).toBe(false);
    if (!older.result.ok) {
      expect(older.result.error.kind).toBe('migration');
      expect(older.result.error.details).toMatchObject({ schemaVersion: 2, supportedVersion: 1 });
    }

    const current = await openWith([createTables, addEmail]);
    expect(current.result).toMatchObject({ ok: true, value: { schemaVersion: 2 } });
    await current.database.close();
  });

  it('rejects invalid migration lists', async () => {
    const duplicate = await openWith([createTables, { ...addEmail, version: 1 }]);
    expect(duplicate.result).toMatchObject({ ok: false, error: { kind: 'migration' } });

    const unnamed = await openWith([{ ...createTables, name: ' ' }]);
    expect(unnamed.result).toMatchObject({ ok: false, error: { kind: 'migration' } });
  });

  it('rejects a migration inserted below the current version', async () => {
    const v3: Migration = { version: 3, name: 'v3', up: async () => undefined };
    await (await openWith([createTables, v3])).database.close();
    const inserted = await openWith([createTables, addEmail, v3]);
    expect(inserted.result).toMatchObject({ ok: false, error: { kind: 'migration' } });
  });
});
