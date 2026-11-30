/** Operating systems the application may run on. */
export type PlatformOS = 'android' | 'ios' | 'web' | 'windows' | 'macos';

/** Basic, non-identifying information about the runtime platform. */
export interface PlatformInfo {
  readonly os: PlatformOS;
  /** OS version as reported by React Native (API level on Android). */
  readonly version: string;
  readonly isTV: boolean;
}

/** Device capabilities that features can query before use. */
export interface PlatformCapabilities {
  readonly hapticFeedback: boolean;
  readonly systemDarkMode: boolean;
}

/** Kind of network the device is attached to. */
export type ConnectionType =
  'wifi' | 'cellular' | 'ethernet' | 'bluetooth' | 'vpn' | 'wimax' | 'other' | 'none' | 'unknown';

/**
 * Network connectivity snapshot.
 *
 * `online` means the device is attached to a network. It does not guarantee
 * internet access or that any backend is reachable; see `isInternetReachable`.
 * `unknown` is reported until the first native reading arrives.
 */
export interface ConnectivityState {
  readonly status: 'unknown' | 'online' | 'offline';
  readonly type: ConnectionType;
  /** `null` while unknown. */
  readonly isConnected: boolean | null;
  /** OS-level reachability estimate. `null` while it has not been determined. */
  readonly isInternetReachable: boolean | null;
}

/** React Native application states. */
export type AppLifecycleState = 'active' | 'background' | 'inactive' | 'unknown' | 'extension';

/**
 * Normalized permission status.
 * - `granted`: the feature may proceed.
 * - `undetermined`: the user has not been asked yet.
 * - `denied`: refused, but the app may ask again.
 * - `blocked`: refused permanently; only the system settings can change it.
 * - `unavailable`: the permission does not exist on this platform.
 */
export type PermissionStatus = 'granted' | 'undetermined' | 'denied' | 'blocked' | 'unavailable';

/** Device permissions SmartSense applications may request. */
export type PermissionKind = 'camera' | 'mediaLibrary' | 'notifications' | 'location';

export interface PermissionResult {
  readonly kind: PermissionKind;
  readonly status: PermissionStatus;
  readonly canAskAgain: boolean;
}
