import { loadAppConfig, readPublicEnv } from '../config/appConfig';
import { runWorkspaceCheck } from '../services/workspaceCheck';
import { formatConnectivity, formatReachability } from '../utils/formatConnectivity';
import { formatPlatform } from '../utils/formatPlatform';

describe('loadAppConfig', () => {
  it('defaults to development with debug logging', () => {
    expect(loadAppConfig({})).toEqual({
      ok: true,
      value: { appEnv: 'development', logLevel: 'debug' },
    });
  });

  it('defaults production builds to warn-level logging', () => {
    expect(loadAppConfig({ EXPO_PUBLIC_APP_ENV: 'production' })).toMatchObject({
      value: { appEnv: 'production', logLevel: 'warn' },
    });
  });

  it('honours an explicit log level', () => {
    expect(
      loadAppConfig({ EXPO_PUBLIC_APP_ENV: 'production', EXPO_PUBLIC_LOG_LEVEL: 'error' }),
    ).toMatchObject({ value: { logLevel: 'error' } });
  });

  it('rejects invalid values with a configuration error naming the variable', () => {
    const result = loadAppConfig({ EXPO_PUBLIC_APP_ENV: 'staging', EXPO_PUBLIC_LOG_LEVEL: 'loud' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('CONFIGURATION');
      expect(result.error.message).toContain('EXPO_PUBLIC_APP_ENV must be one of');
      expect(result.error.message).toContain('EXPO_PUBLIC_LOG_LEVEL must be one of');
      expect(result.error.message).not.toContain('staging');
    }
  });

  it('reads only public variables from the environment', () => {
    expect(Object.keys(readPublicEnv()).every((key) => key.startsWith('EXPO_PUBLIC_'))).toBe(true);
  });
});

describe('formatPlatform', () => {
  it('formats Android API levels and other platforms', () => {
    expect(formatPlatform({ os: 'android', version: '35', isTV: false })).toBe('Android · API 35');
    expect(formatPlatform({ os: 'ios', version: '18.0', isTV: false })).toBe('iOS · 18.0');
  });
});

describe('formatConnectivity', () => {
  const base = { type: 'wifi', isConnected: true, isInternetReachable: true } as const;

  it('labels each connectivity status', () => {
    expect(formatConnectivity({ ...base, status: 'online' })).toBe('Online · Wi-Fi');
    expect(formatConnectivity({ ...base, status: 'offline', type: 'none' })).toBe('Offline');
    expect(formatConnectivity({ ...base, status: 'unknown' })).toBe('Checking…');
  });

  it('reports OS reachability separately from network attachment', () => {
    expect(formatReachability({ ...base, status: 'online', isInternetReachable: false })).toBe(
      'Not reachable',
    );
    expect(formatReachability({ ...base, status: 'online', isInternetReachable: null })).toBe(
      'Not determined',
    );
    expect(formatReachability({ ...base, status: 'online' })).toBe('Reachable');
  });
});

describe('runWorkspaceCheck', () => {
  it('confirms all runtime workspace packages resolve', () => {
    expect(runWorkspaceCheck()).toEqual({
      ok: true,
      value: {
        loaded: ['@smartsense/core', '@smartsense/platform', '@smartsense/ui'],
        missing: [],
      },
    });
  });
});
