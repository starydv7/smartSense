import { create } from 'zustand';

import type { AppError } from '@smartsense/core';
import type { DatabaseInfo } from '@smartsense/database';
import { UNKNOWN_CONNECTIVITY } from '@smartsense/platform';
import type {
  AppPreferences,
  ConnectivityState,
  InitializationState,
  Result,
  ThemePreference,
} from '@smartsense/types';

import type { AppConfig } from '@/config/appConfig';
import type { AppStartup } from '@/services/initializeApp';

/**
 * Application-wide state. Holds only cross-cutting values; feature state belongs
 * with its feature. Preferences are kept in memory and reset when the app restarts.
 */
export interface AppState {
  readonly initialization: InitializationState;
  /** Validated configuration; `null` until initialization succeeds. */
  readonly config: AppConfig | null;
  /** Local database details from startup; `null` until initialization succeeds. */
  readonly databaseInfo: DatabaseInfo | null;
  readonly preferences: AppPreferences;
  readonly connectivity: ConnectivityState;
  completeInitialization(result: Result<AppStartup, AppError>): void;
  setThemePreference(preference: ThemePreference): void;
  setConnectivity(state: ConnectivityState): void;
}

export const useAppStore = create<AppState>()((set) => ({
  initialization: { status: 'pending' },
  config: null,
  databaseInfo: null,
  preferences: { themePreference: 'system' },
  connectivity: UNKNOWN_CONNECTIVITY,
  completeInitialization: (result) =>
    set(
      result.ok
        ? {
            initialization: { status: 'ready' },
            config: result.value.config,
            databaseInfo: result.value.database,
          }
        : {
            initialization: { status: 'failed', error: result.error.toJSON() },
            config: null,
            databaseInfo: null,
          },
    ),
  setThemePreference: (themePreference) =>
    set((state) => ({ preferences: { ...state.preferences, themePreference } })),
  setConnectivity: (connectivity) => set({ connectivity }),
}));

// Selector hooks keep components subscribed to just the slice they render.
export const useThemePreference = () => useAppStore((state) => state.preferences.themePreference);
export const useConnectivity = () => useAppStore((state) => state.connectivity);
export const useInitialization = () => useAppStore((state) => state.initialization);
export const useDatabaseInfo = () => useAppStore((state) => state.databaseInfo);
