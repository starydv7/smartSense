import { AppError, createLogger, err, type LogEntry, ok, REDACTED } from '@smartsense/core';
import { DatabaseError, type DatabaseInfo } from '@smartsense/database';

import { database } from '../services/database';
import { installGlobalErrorHandler, reportError } from '../services/errorReporting';
import { initializeApp } from '../services/initializeApp';

function memoryLogger() {
  const entries: LogEntry[] = [];
  const logger = createLogger({ sink: (entry) => entries.push(entry), minLevel: 'debug' });
  return { logger, entries };
}

const databaseInfo: DatabaseInfo = {
  name: 'smartsense.db',
  schemaVersion: 0,
  latestVersion: 0,
  appliedMigrations: [],
};
const openOk = async () => ok(databaseInfo);

describe('reportError', () => {
  it('normalizes errors and redacts sensitive context', () => {
    const { logger, entries } = memoryLogger();
    reportError(new AppError('TIMEOUT', 'Took too long'), { token: 'abc', screen: 'home' }, logger);
    reportError('plain text failure', {}, logger);
    expect(entries.map(({ level, message, context }) => ({ level, message, context }))).toEqual([
      {
        level: 'error',
        message: 'Took too long',
        context: { code: 'TIMEOUT', token: REDACTED, screen: 'home' },
      },
      { level: 'error', message: 'plain text failure', context: { code: 'UNKNOWN' } },
    ]);
  });
});

describe('installGlobalErrorHandler', () => {
  it('logs uncaught errors, delegates to the previous handler, and can be removed', () => {
    const previous = jest.fn();
    ErrorUtils.setGlobalHandler(previous);
    const { logger, entries } = memoryLogger();

    const uninstall = installGlobalErrorHandler(logger);
    const error = new Error('Uncaught');
    ErrorUtils.getGlobalHandler()(error, true);

    expect(entries[0]).toMatchObject({
      level: 'error',
      message: 'Uncaught',
      context: { source: 'global', fatal: true },
    });
    expect(previous).toHaveBeenCalledWith(error, true);

    uninstall();
    expect(ErrorUtils.getGlobalHandler()).toBe(previous);
  });
});

describe('initializeApp', () => {
  it('applies the configured log level, opens the database, and returns both', async () => {
    const verbose = memoryLogger();
    const result = await initializeApp({
      logger: verbose.logger,
      loadConfig: () => ok({ appEnv: 'preview', logLevel: 'info' }),
      openDatabase: openOk,
    });
    expect(result).toEqual({
      ok: true,
      value: { config: { appEnv: 'preview', logLevel: 'info' }, database: databaseInfo },
    });
    expect(verbose.logger.minLevel).toBe('info');
    expect(verbose.entries.map((entry) => entry.message)).toEqual(['SmartSense initialized']);

    const quiet = memoryLogger();
    await initializeApp({
      logger: quiet.logger,
      loadConfig: () => ok({ appEnv: 'production', logLevel: 'error' }),
      openDatabase: openOk,
    });
    expect(quiet.entries).toEqual([]);
  });

  it('stops before opening the database when configuration is invalid', async () => {
    const { logger, entries } = memoryLogger();
    const openDatabase = jest.fn(openOk);
    const failure = new AppError('CONFIGURATION', 'Invalid configuration: X is required.', {
      details: { issues: [{ key: 'x', env: 'X', problem: 'missing', message: 'X is required' }] },
    });
    const result = await initializeApp({ logger, loadConfig: () => err(failure), openDatabase });
    expect(result).toEqual({ ok: false, error: failure });
    expect(openDatabase).not.toHaveBeenCalled();
    expect(entries[0]).toMatchObject({ level: 'error', message: 'Configuration is invalid' });
  });

  it('returns database failures and logs only their kind', async () => {
    const { logger, entries } = memoryLogger();
    const failure = new DatabaseError('migration', 'Migration 2 (x) failed and was rolled back.');
    const result = await initializeApp({
      logger,
      loadConfig: () => ok({ appEnv: 'development', logLevel: 'debug' }),
      openDatabase: async () => err(failure),
    });
    expect(result).toEqual({ ok: false, error: failure });
    expect(entries.at(-1)).toMatchObject({
      message: 'Local database is unavailable',
      context: { kind: 'migration' },
    });
  });
});

describe('app database', () => {
  it('opens offline with the engine metadata and generic questionnaire tables, and supports transactions', async () => {
    const result = await database.open();
    expect(result).toMatchObject({ ok: true, value: { name: 'smartsense.db', schemaVersion: 3 } });

    const tables = await database.all<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    );
    expect(tables.map((table) => table.name)).toEqual([
      '_smartsense_migrations',
      'conversation_sessions',
      'questionnaire_definitions',
      'questionnaire_responses',
      'sync_outbox',
    ]);
    await expect(database.transaction(async (tx) => tx.first('SELECT 1 AS one'))).resolves.toEqual({
      one: 1,
    });
  });
});
