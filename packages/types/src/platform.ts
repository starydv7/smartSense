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
