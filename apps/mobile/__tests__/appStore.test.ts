import { AppError, err, ok } from '@smartsense/core';
import { UNKNOWN_CONNECTIVITY } from '@smartsense/platform';

import { useAppStore } from '../state/appStore';

beforeEach(() => useAppStore.setState(useAppStore.getInitialState(), true));

describe('app store', () => {
  it('starts pending, following the system theme, with unknown connectivity', () => {
    const state = useAppStore.getState();
    expect(state.initialization).toEqual({ status: 'pending' });
    expect(state.config).toBeNull();
    expect(state.preferences).toEqual({ themePreference: 'system' });
    expect(state.connectivity).toBe(UNKNOWN_CONNECTIVITY);
  });

  it('updates the theme preference without replacing other state', () => {
    const before = useAppStore.getState();
    before.setThemePreference('dark');
    const after = useAppStore.getState();
    expect(after.preferences.themePreference).toBe('dark');
    expect(after.connectivity).toBe(before.connectivity);
    expect(after.initialization).toBe(before.initialization);
    expect(before.preferences.themePreference).toBe('system');
  });

  it('records successful initialization with its configuration and database', () => {
    const config = { appEnv: 'preview', logLevel: 'info' } as const;
    const database = {
      name: 'smartsense.db',
      schemaVersion: 0,
      latestVersion: 0,
      appliedMigrations: [],
    };
    useAppStore.getState().completeInitialization(ok({ config, database }));
    expect(useAppStore.getState()).toMatchObject({
      initialization: { status: 'ready' },
      config,
      databaseInfo: database,
    });
  });

  it('records failed initialization as a serializable error', () => {
    useAppStore.getState().completeInitialization(err(new AppError('CONFIGURATION', 'bad')));
    expect(useAppStore.getState()).toMatchObject({
      initialization: { status: 'failed', error: { code: 'CONFIGURATION', message: 'bad' } },
      config: null,
      databaseInfo: null,
    });
  });

  it('records connectivity readings', () => {
    useAppStore.getState().setConnectivity({
      status: 'offline',
      type: 'none',
      isConnected: false,
      isInternetReachable: false,
    });
    expect(useAppStore.getState().connectivity.status).toBe('offline');
  });

  it('notifies subscribers only for changes', () => {
    const listener = jest.fn();
    const unsubscribe = useAppStore.subscribe(listener);
    useAppStore.getState().setThemePreference('light');
    unsubscribe();
    useAppStore.getState().setThemePreference('dark');
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
