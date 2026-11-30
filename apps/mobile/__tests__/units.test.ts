import { parseAppEnvironment } from '../constants/env';
import { createLogger } from '../services/logger';
import { runWorkspaceCheck } from '../services/workspaceCheck';
import { formatPlatform } from '../utils/formatPlatform';

describe('parseAppEnvironment', () => {
  it('accepts known environments and falls back to development', () => {
    expect(parseAppEnvironment('production')).toBe('production');
    expect(parseAppEnvironment('preview')).toBe('preview');
    expect(parseAppEnvironment('staging')).toBe('development');
    expect(parseAppEnvironment(undefined)).toBe('development');
  });
});

describe('formatPlatform', () => {
  it('formats Android API levels and other platforms', () => {
    expect(formatPlatform({ os: 'android', version: '35', isTV: false })).toBe('Android · API 35');
    expect(formatPlatform({ os: 'ios', version: '18.0', isTV: false })).toBe('iOS · 18.0');
  });
});

describe('createLogger', () => {
  it('forwards every level to the sink', () => {
    const sink = jest.fn();
    const logger = createLogger(sink);
    logger.debug('d');
    logger.info('i', { a: 1 });
    logger.warn('w');
    logger.error('e');
    expect(sink.mock.calls).toEqual([
      ['debug', 'd', undefined],
      ['info', 'i', { a: 1 }],
      ['warn', 'w', undefined],
      ['error', 'e', undefined],
    ]);
  });
});

describe('runWorkspaceCheck', () => {
  it('confirms all runtime workspace packages resolve', () => {
    const result = runWorkspaceCheck();
    expect(result).toEqual({
      ok: true,
      value: {
        loaded: ['@smartsense/core', '@smartsense/platform', '@smartsense/ui'],
        missing: [],
      },
    });
  });
});
