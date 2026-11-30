import type { AppEnvironment } from './common';
import type { LogLevel } from './logger';
import type { AppErrorShape } from './result';

/** Resolved color scheme used for rendering. */
export type ColorScheme = 'light' | 'dark';

/** User's theme choice. `system` follows the device appearance setting. */
export type ThemePreference = 'system' | ColorScheme;

/** Application-wide user preferences. */
export interface AppPreferences {
  readonly themePreference: ThemePreference;
}

/** Lifecycle of application startup. */
export type InitializationState =
  | { readonly status: 'pending' }
  | { readonly status: 'ready' }
  | { readonly status: 'failed'; readonly error: AppErrorShape };

/** Configuration every SmartSense application provides. Apps may extend it. */
export interface BaseAppConfig {
  readonly appEnv: AppEnvironment;
  readonly logLevel: LogLevel;
}
