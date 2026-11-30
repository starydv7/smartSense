import { AppError } from '@smartsense/core';

import { authors, openTestDatabase } from '../../testing/fixtures';
import type { Database } from '../database';
import { createRepository } from '../repository';
import type { QueryExecutor } from '../transaction';

let database: Database;

beforeEach(async () => {
  database = await openTestDatabase();
});

afterEach(() => database.close());

const countAuthors = async () =>
  (await database.first<{ total: number }>('SELECT COUNT(*) AS total FROM authors'))?.total;

describe('transactions', () => {
  it('commits all work when the callback resolves', async () => {
    const result = await database.transaction(async (tx) => {
      const repo = createRepository(tx, authors);
      await repo.create({ id: 'a1', name: 'Ada' });
      await repo.create({ id: 'a2', name: 'Grace' });
      return 'done';
    });
    expect(result).toBe('done');
    expect(await countAuthors()).toBe(2);
  });

  it('rolls back everything when the callback throws, and rethrows app errors unchanged', async () => {
    const abort = new AppError('VALIDATION', 'Stop here');
    await expect(
      database.transaction(async (tx) => {
        await createRepository(tx, authors).create({ id: 'a1', name: 'Ada' });
        throw abort;
      }),
    ).rejects.toBe(abort);
    expect(await countAuthors()).toBe(0);
  });

  it('rolls back when a statement violates a constraint', async () => {
    await expect(
      database.transaction(async (tx) => {
        const repo = createRepository(tx, authors);
        await repo.create({ id: 'a1', name: 'Ada' });
        await repo.create({ id: 'a2', name: 'Ada' });
      }),
    ).rejects.toMatchObject({ kind: 'constraint', constraint: 'unique' });
    expect(await countAuthors()).toBe(0);
  });

  it('wraps unexpected errors in a DatabaseError', async () => {
    await expect(
      database.transaction(async () => {
        throw new Error('boom');
      }),
    ).rejects.toMatchObject({ code: 'DATABASE', kind: 'transaction' });
  });

  it('does not let the transaction handle be used after it finishes', async () => {
    let leaked: QueryExecutor | null = null;
    await database.transaction(async (tx) => {
      leaked = tx;
    });
    await expect(leaked!.run('SELECT 1')).rejects.toMatchObject({ kind: 'transaction' });
  });

  it('queues other operations until the transaction ends', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const transaction = database.transaction(async (tx) => {
      await tx.run('INSERT INTO authors (id, name) VALUES (?, ?)', ['a1', 'Ada']);
      await gate;
      throw new AppError('VALIDATION', 'rolled back');
    });
    // Issued while the transaction is open; must not observe or join it.
    const outside = countAuthors();
    release();
    await expect(transaction).rejects.toThrow('rolled back');
    await expect(outside).resolves.toBe(0);
  });
});
