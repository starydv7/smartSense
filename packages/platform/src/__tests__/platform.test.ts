import * as platform from '../index';

// The `jest-expo/android` preset sets Platform.OS to "android".
describe('@smartsense/platform', () => {
  it('exposes the intended runtime exports', () => {
    expect(Object.keys(platform).sort()).toEqual(
      [
        'getPlatformCapabilities',
        'getPlatformInfo',
        'hasCapability',
        'isAndroid',
        'isIOS',
        'isWeb',
        'platformSelect',
        'requireCapability',
      ].sort(),
    );
  });

  it('reports Android platform information', () => {
    const info = platform.getPlatformInfo();
    expect(info.os).toBe('android');
    expect(typeof info.version).toBe('string');
    expect(platform.isAndroid()).toBe(true);
    expect(platform.isIOS()).toBe(false);
    expect(platform.isWeb()).toBe(false);
  });

  it('selects platform-specific values with a default', () => {
    expect(platform.platformSelect({ android: 'a', default: 'd' })).toBe('a');
    expect(platform.platformSelect({ ios: 'i', default: 'd' })).toBe('d');
  });

  it('returns a result for capability checks', () => {
    expect(platform.getPlatformCapabilities()).toEqual({
      hapticFeedback: true,
      systemDarkMode: true,
    });
    expect(platform.requireCapability('hapticFeedback')).toEqual({ ok: true, value: true });
  });
});
