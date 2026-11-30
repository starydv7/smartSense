import { authors, note, notes, openTestDatabase } from '../../testing/fixtures';
import type { Database } from '../database';
import { DatabaseError } from '../errors';
import { createRepository, defineEntity } from '../repository';

let database: Database;

beforeEach(async () => {
  database = await openTestDatabase();
});

afterEach(() => database.close());

describe('repository CRUD', () => {
  it('creates, reads, updates and deletes records with typed values', async () => {
    const repo = createRepository(database, notes);
    const created = await repo.create(
      note({ title: 'First', priority: 3, score: 4.5, archived: true, meta: { tags: ['a'] } }),
    );
    expect(created.id).toMatch(/^[0-9a-f-]{36}$/);

    await expect(repo.findById(created.id)).resolves.toEqual({
      id: created.id,
      authorId: null,
      title: 'First',
      priority: 3,
      score: 4.5,
      archived: true,
      meta: { tags: ['a'] },
    });

    const updated = await repo.update(created.id, { title: 'Renamed', archived: false });
    expect(updated).toMatchObject({ title: 'Renamed', archived: false, priority: 3 });
    await expect(repo.findById(created.id)).resolves.toMatchObject({
      title: 'Renamed',
      archived: false,
    });

    await expect(repo.delete(created.id)).resolves.toBe(true);
    await expect(repo.delete(created.id)).resolves.toBe(false);
    await expect(repo.findById(created.id)).resolves.toBeNull();
  });

  it('uses a provided id and a custom id generator', async () => {
    await expect(
      createRepository(database, notes).create(note({ id: 'fixed' })),
    ).resolves.toMatchObject({
      id: 'fixed',
    });
    const counter = defineEntity({ ...notes.definition, generateId: () => 'generated-1' });
    await expect(createRepository(database, counter).create(note())).resolves.toMatchObject({
      id: 'generated-1',
    });
  });

  it('reports not_found when updating a missing record', async () => {
    await expect(
      createRepository(database, notes).update('nope', { title: 'x' }),
    ).rejects.toMatchObject({
      kind: 'not_found',
    });
  });

  it('stores hostile text literally (parameterized SQL)', async () => {
    const repo = createRepository(database, authors);
    const hostile = "Robert'); DROP TABLE authors; --";
    await repo.create({ id: 'a1', name: hostile });
    await expect(repo.findById('a1')).resolves.toEqual({ id: 'a1', name: hostile });
    await expect(repo.count()).resolves.toBe(1);
  });
});

describe('validation and integrity', () => {
  it('reports every type problem with field paths before touching SQLite', async () => {
    const repo = createRepository(database, notes);
    const attempt = repo.create({
      ...note(),
      title: 42,
      priority: 1.5,
      archived: 'yes',
      extra: true,
    } as never);
    await expect(attempt).rejects.toBeInstanceOf(DatabaseError);
    await expect(attempt).rejects.toMatchObject({
      kind: 'validation',
      issues: [
        { path: 'extra', message: 'is not a known field' },
        { path: 'title', message: 'must be text' },
        { path: 'priority', message: 'must be a whole number' },
        { path: 'archived', message: 'must be true or false' },
      ],
    });
    await expect(repo.count()).resolves.toBe(0);
  });

  it('requires non-nullable fields and runs custom rules', async () => {
    const repo = createRepository(database, authors);
    await expect(repo.create({ name: undefined } as never)).rejects.toMatchObject({
      issues: [{ path: 'name', message: 'is required' }],
    });
    await expect(repo.create({ name: '   ' })).rejects.toMatchObject({
      issues: [{ path: 'name', message: 'must not be blank' }],
    });
  });

  it('maps SQLite constraints to friendly errors without raw SQL details', async () => {
    const repo = createRepository(database, authors);
    await repo.create({ id: 'a1', name: 'Ada' });
    const duplicate = repo.create({ id: 'a2', name: 'Ada' });
    await expect(duplicate).rejects.toMatchObject({
      kind: 'constraint',
      constraint: 'unique',
      message: 'A record with the same unique value already exists.',
    });

    await expect(
      createRepository(database, notes).create(note({ priority: 9 })),
    ).rejects.toMatchObject({
      constraint: 'check',
    });
    await expect(
      createRepository(database, notes).create(note({ authorId: 'ghost' })),
    ).rejects.toMatchObject({
      constraint: 'foreign_key',
    });
  });

  it('prevents changing ids', async () => {
    const repo = createRepository(database, authors);
    await repo.create({ id: 'a1', name: 'Ada' });
    await expect(repo.update('a1', { id: 'a2' } as never)).rejects.toMatchObject({
      issues: [{ path: 'id', message: 'cannot be changed' }],
    });
  });

  it('rejects invalid or reserved definitions', () => {
    expect(() => defineEntity({ table: 'bad name', fields: { id: { type: 'text' } } })).toThrow(
      'not a valid table or column name',
    );
    expect(() =>
      defineEntity({ table: '_smartsense_migrations', fields: { id: { type: 'text' } } }),
    ).toThrow('reserved');
    expect(() => defineEntity({ table: 'things', fields: { id: { type: 'integer' } } })).toThrow(
      '"id" field',
    );
  });
});

describe('queries', () => {
  beforeEach(async () => {
    const repo = createRepository(database, notes);
    for (const [index, title] of ['alpha', 'beta', 'gamma', 'delta', 'epsilon'].entries()) {
      await repo.create(
        note({
          id: `n${index + 1}`,
          title,
          priority: index % 3,
          archived: index % 2 === 0,
          score: index === 4 ? null : index,
        }),
      );
    }
  });

  it('filters by equality, operators, lists, patterns and null', async () => {
    const repo = createRepository(database, notes);
    const ids = async (where: Parameters<typeof repo.list>[0]) =>
      (await repo.list(where)).map((n) => n.id);

    expect(await ids({ where: { archived: true } })).toEqual(['n1', 'n3', 'n5']);
    expect(await ids({ where: { priority: { gte: 1, lt: 2 } } })).toEqual(['n2', 'n5']);
    expect(await ids({ where: { id: { in: ['n2', 'n4'] } } })).toEqual(['n2', 'n4']);
    expect(await ids({ where: { id: { in: [] } } })).toEqual([]);
    expect(await ids({ where: { title: { like: '%ta' } } })).toEqual(['n2', 'n4']);
    expect(await ids({ where: { score: null } })).toEqual(['n5']);
    expect(await ids({ where: { score: { ne: null }, archived: false } })).toEqual(['n2', 'n4']);
    await expect(repo.count({ archived: false })).resolves.toBe(2);
  });

  it('sorts with a stable id tiebreaker', async () => {
    const repo = createRepository(database, notes);
    const sorted = await repo.list({ orderBy: [{ field: 'priority', direction: 'desc' }] });
    expect(sorted.map((n) => n.id)).toEqual(['n3', 'n2', 'n5', 'n1', 'n4']);
  });

  it('paginates with totals', async () => {
    const repo = createRepository(database, notes);
    const first = await repo.page({ pageSize: 2 });
    expect(first).toMatchObject({
      page: 1,
      pageSize: 2,
      total: 5,
      pageCount: 3,
      hasNextPage: true,
    });
    expect(first.items.map((n) => n.id)).toEqual(['n1', 'n2']);

    const last = await repo.page({ page: 3, pageSize: 2 });
    expect(last.items.map((n) => n.id)).toEqual(['n5']);
    expect(last.hasNextPage).toBe(false);

    expect((await repo.list({ limit: 2, offset: 1 })).map((n) => n.id)).toEqual(['n2', 'n3']);
  });

  it('rejects unknown fields, bad operators and invalid paging', async () => {
    const repo = createRepository(database, notes);
    await expect(repo.list({ where: { nope: 1 } as never })).rejects.toMatchObject({
      kind: 'validation',
    });
    await expect(repo.list({ where: { title: { regex: '.' } } as never })).rejects.toMatchObject({
      kind: 'validation',
    });
    await expect(repo.list({ where: { meta: 'x' } })).rejects.toMatchObject({ kind: 'validation' });
    await expect(repo.list({ where: { priority: 'high' } as never })).rejects.toMatchObject({
      kind: 'validation',
    });
    await expect(repo.list({ orderBy: [{ field: 'title; DROP' as never }] })).rejects.toMatchObject(
      {
        kind: 'validation',
      },
    );
    await expect(repo.page({ pageSize: 0 })).rejects.toMatchObject({ kind: 'validation' });
    await expect(repo.list({ limit: 5000 })).rejects.toMatchObject({ kind: 'validation' });
  });
});
