import { openExpoDatabase } from '../expo';

// expo-sqlite is native and cannot run in Node. This checks only that the adapter maps
// the driver interface onto Expo's API; engine behaviour is tested against real SQLite.
const mockStatement = {
  executeAsync: jest.fn(async () => ({ changes: 1, lastInsertRowId: 7 })),
  finalizeAsync: jest.fn(async () => undefined),
};
const mockExpoDatabase = {
  execAsync: jest.fn(async () => undefined),
  runAsync: jest.fn(async () => ({ changes: 2, lastInsertRowId: 3 })),
  getAllAsync: jest.fn(async () => [{ id: 'a' }]),
  prepareAsync: jest.fn(async () => mockStatement),
  closeAsync: jest.fn(async () => undefined),
};

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn(async () => mockExpoDatabase) }));

describe('openExpoDatabase', () => {
  it('maps the driver interface onto expo-sqlite', async () => {
    const connection = await openExpoDatabase('app.db');
    const { openDatabaseAsync } = jest.requireMock<{ openDatabaseAsync: jest.Mock }>('expo-sqlite');
    expect(openDatabaseAsync).toHaveBeenCalledWith('app.db');

    await connection.exec('PRAGMA foreign_keys = ON');
    expect(mockExpoDatabase.execAsync).toHaveBeenCalledWith('PRAGMA foreign_keys = ON');

    await expect(connection.run('INSERT INTO t VALUES (?)', ['x'])).resolves.toEqual({
      changes: 2,
      lastInsertRowId: 3,
    });
    expect(mockExpoDatabase.runAsync).toHaveBeenCalledWith('INSERT INTO t VALUES (?)', ['x']);

    await expect(connection.all('SELECT * FROM t WHERE id = ?', ['a'])).resolves.toEqual([
      { id: 'a' },
    ]);

    const prepared = await connection.prepare('INSERT INTO t VALUES (?)');
    await expect(prepared.run([1])).resolves.toEqual({ changes: 1, lastInsertRowId: 7 });
    await prepared.finalize();
    expect(mockStatement.finalizeAsync).toHaveBeenCalledTimes(1);

    await connection.close();
    expect(mockExpoDatabase.closeAsync).toHaveBeenCalledTimes(1);
  });
});
