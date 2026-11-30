import { createConsoleSink, createLogger, type LogEntry } from '../logger';
import { REDACTED, redactSensitive } from '../redact';

const fixedDate = new Date('2026-01-01T00:00:00.000Z');

function setup(minLevel?: 'debug' | 'info' | 'warn' | 'error') {
  const entries: LogEntry[] = [];
  const logger = createLogger({
    sink: (entry) => entries.push(entry),
    now: () => fixedDate,
    ...(minLevel === undefined ? {} : { minLevel }),
  });
  return { logger, entries };
}

describe('createLogger', () => {
  it('defaults to info and filters lower levels', () => {
    const { logger, entries } = setup();
    logger.debug('hidden');
    logger.info('shown');
    expect(logger.minLevel).toBe('info');
    expect(entries).toEqual([
      { level: 'info', message: 'shown', timestamp: '2026-01-01T00:00:00.000Z' },
    ]);
  });

  it('can change the minimum level at runtime', () => {
    const { logger, entries } = setup('error');
    logger.warn('dropped');
    logger.setMinLevel('debug');
    logger.debug('kept');
    expect(entries.map((entry) => entry.message)).toEqual(['kept']);
  });

  it('always redacts sensitive context', () => {
    const { logger, entries } = setup('debug');
    logger.error('Request failed', { password: 'hunter2', nested: { authToken: 'abc' }, id: 7 });
    expect(entries[0]?.context).toEqual({
      password: REDACTED,
      nested: { authToken: REDACTED },
      id: 7,
    });
  });
});

describe('createConsoleSink', () => {
  it('writes to the console method matching the level', () => {
    const target = { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() };
    const sink = createConsoleSink('Test', target);
    sink({ level: 'warn', message: 'careful', timestamp: '' });
    sink({ level: 'error', message: 'failed', context: { id: 1 }, timestamp: '' });
    expect(target.warn).toHaveBeenCalledWith('[Test] careful');
    expect(target.error).toHaveBeenCalledWith('[Test] failed', { id: 1 });
    expect(target.info).not.toHaveBeenCalled();
  });
});

describe('redactSensitive', () => {
  it('redacts sensitive keys at any depth', () => {
    expect(
      redactSensitive({
        user: { name: 'A', Password: 'x', apiKey: 'k', api_key: 'k', pin: '1234', spin: 1 },
        items: [{ sessionId: 's' }],
      }),
    ).toEqual({
      user: {
        name: 'A',
        Password: REDACTED,
        apiKey: REDACTED,
        api_key: REDACTED,
        pin: REDACTED,
        spin: 1,
      },
      items: [{ sessionId: REDACTED }],
    });
  });

  it('reduces errors and dates, drops functions, and handles cycles', () => {
    const cyclic: Record<string, unknown> = { a: 1 };
    cyclic.self = cyclic;
    expect(
      redactSensitive({
        error: Object.assign(new Error('boom'), { code: 'E1', token: 'secret' }),
        at: fixedDate,
        fn: () => 1,
        cyclic,
      }),
    ).toEqual({
      error: { name: 'Error', message: 'boom', code: 'E1' },
      at: '2026-01-01T00:00:00.000Z',
      cyclic: { a: 1, self: '[Circular]' },
    });
  });

  it('passes primitives through and truncates deep nesting', () => {
    expect(redactSensitive('text')).toBe('text');
    expect(redactSensitive(null)).toBeNull();
    const deep = { a: { b: { c: { d: { e: { f: { g: 1 } } } } } } };
    expect(JSON.stringify(redactSensitive(deep))).toContain('[Truncated]');
  });
});
