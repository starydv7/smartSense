import { Platform } from 'react-native';

import type { PlatformCapabilities, PlatformInfo, PlatformOS } from '@smartsense/types';

/** Returns basic, non-identifying information about the current platform. */
export function getPlatformInfo(): PlatformInfo {
  return {
    os: Platform.OS as PlatformOS,
    version: String(Platform.Version),
    isTV: Platform.isTV,
  };
}

export function isAndroid(): boolean {
  return Platform.OS === 'android';
}

export function isIOS(): boolean {
  return Platform.OS === 'ios';
}

export function isWeb(): boolean {
  return Platform.OS === 'web';
}

/** Capabilities that can be determined without native modules. */
export function getPlatformCapabilities(): PlatformCapabilities {
  const mobile = isAndroid() || isIOS();
  return {
    hapticFeedback: mobile && !Platform.isTV,
    systemDarkMode: mobile || isWeb(),
  };
}

/**
 * Typed wrapper around `Platform.select` that requires a `default` value,
 * so every platform resolves to a defined result.
 */
export function platformSelect<T>(
  options: Partial<Record<PlatformOS, T>> & { readonly default: T },
): T {
  return options[Platform.OS as PlatformOS] ?? options.default;
}
