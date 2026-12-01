import type { NetInfoState } from '@react-native-community/netinfo';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppError, err } from '@smartsense/core';
import { DatabaseError } from '@smartsense/database';
import { darkTheme, lightTheme, ThemeProvider } from '@smartsense/ui';

import NotFoundScreen from '../app/+not-found';
import RootLayout from '../app/_layout';
import HomeScreen from '../app/index';
import SettingsScreen from '../app/settings';
import UiCatalogScreen from '../app/ui-catalog';
import { AppBootstrap } from '../providers/AppBootstrap';
import { useAppStore } from '../state/appStore';

const NetInfo = jest.requireMock<{ addEventListener: jest.Mock }>(
  '@react-native-community/netinfo',
);

const routes = {
  _layout: RootLayout,
  index: HomeScreen,
  settings: SettingsScreen,
  'ui-catalog': UiCatalogScreen,
  '+not-found': NotFoundScreen,
};

let emitConnectivity: (state: Partial<NetInfoState>) => void = () => undefined;
const unsubscribe = jest.fn();

beforeEach(() => {
  useAppStore.setState(useAppStore.getInitialState(), true);
  unsubscribe.mockClear();
  NetInfo.addEventListener.mockClear();
  NetInfo.addEventListener.mockImplementation((listener: (state: NetInfoState) => void) => {
    emitConnectivity = (state) =>
      listener({
        type: 'wifi',
        isConnected: true,
        isInternetReachable: true,
        details: null,
        ...state,
      } as NetInfoState);
    return unsubscribe;
  });
});

describe('SmartSense app shell', () => {
  it('boots and renders the home route with shared UI components', async () => {
    await renderRouter(routes, { initialUrl: '/' });

    expect(await screen.findByRole('header', { name: 'SmartSense' })).toBeOnTheScreen();
    expect(screen).toHavePathname('/');
    expect(screen.getByText('@smartsense/ui')).toBeOnTheScreen();
    expect(screen.getByText(/Android · API/)).toBeOnTheScreen();
    expect(useAppStore.getState().initialization).toEqual({ status: 'ready' });
  });

  it('runs the workspace check from the shared Button', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Run workspace check' }));
    expect(
      await screen.findByText('All 3 runtime packages loaded. Types verified at build time.'),
    ).toBeOnTheScreen();
  });

  it('subscribes to connectivity once and shows live changes', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    expect(await screen.findByText('Checking…')).toBeOnTheScreen();

    await act(() => emitConnectivity({}));
    expect(screen.getByText('Online · Wi-Fi')).toBeOnTheScreen();

    await act(() => emitConnectivity({ type: 'none' as NetInfoState['type'], isConnected: false }));
    expect(screen.getByText('Offline')).toBeOnTheScreen();
    expect(NetInfo.addEventListener).toHaveBeenCalledTimes(1);
  });
});

describe('navigation', () => {
  it('navigates from home to settings', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Settings' }));
    expect(screen).toHavePathname('/settings');
    expect(await screen.findByText('Diagnostics')).toBeOnTheScreen();
  });

  it('opens a deep link directly', async () => {
    await renderRouter(routes, { initialUrl: '/ui-catalog' });
    expect(await screen.findByLabelText('Quantity')).toBeOnTheScreen();
    expect(screen).toHavePathname('/ui-catalog');
  });

  it('shows the not-found fallback for unknown links and returns home', async () => {
    await renderRouter(routes, { initialUrl: '/does-not-exist' });
    expect(await screen.findByText('Page not found')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Go to home' }));
    expect(screen).toHavePathname('/');
  });
});

describe('theme switching', () => {
  it('applies the selected theme across the app', async () => {
    await renderRouter(routes, { initialUrl: '/settings' });
    const heading = await screen.findByText('Appearance');
    expect(heading).toHaveStyle({ color: lightTheme.colors.textPrimary });
    expect(screen.getByRole('radio', { name: 'System' })).toBeChecked();

    await fireEvent.press(screen.getByRole('radio', { name: 'Dark' }));
    expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked();
    expect(screen.getByText('Appearance')).toHaveStyle({ color: darkTheme.colors.textPrimary });
    expect(useAppStore.getState().preferences.themePreference).toBe('dark');

    await fireEvent.press(screen.getByRole('radio', { name: 'Light' }));
    expect(screen.getByText('Appearance')).toHaveStyle({ color: lightTheme.colors.textPrimary });
  });
});

describe('form validation on the UI catalog', () => {
  it('shows validation messages on demand', async () => {
    await renderRouter(routes, { initialUrl: '/ui-catalog' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Validate' }));
    expect(screen.getByText('Enter a name.')).toBeOnTheScreen();
    expect(screen.getByText('Choose a size.')).toBeOnTheScreen();

    await fireEvent.changeText(screen.getByLabelText('Name'), 'Test');
    expect(screen.queryByText('Enter a name.')).toBeNull();
  });
});

describe('AppBootstrap', () => {
  function renderBootstrap(failure: AppError) {
    return render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}
      >
        <ThemeProvider>
          <AppBootstrap initialize={async () => err(failure)}>
            <></>
          </AppBootstrap>
        </ThemeProvider>
      </SafeAreaProvider>,
    );
  }

  it('shows a fallback instead of the app when configuration is invalid', async () => {
    await renderBootstrap(new AppError('CONFIGURATION', 'Invalid configuration: X is required.'));
    expect(await screen.findByText('SmartSense could not start')).toBeOnTheScreen();
    expect(screen.getByText(/Invalid configuration: X is required\./)).toBeOnTheScreen();
    expect(useAppStore.getState().initialization).toMatchObject({ status: 'failed' });
  });

  it('shows recovery guidance, not a reset, when the database cannot open', async () => {
    await renderBootstrap(
      new DatabaseError('migration', 'Migration 2 (x) failed and was rolled back.'),
    );
    expect(await screen.findByText('Local data could not be opened')).toBeOnTheScreen();
    expect(screen.getByText(/Your data has not been deleted/)).toBeOnTheScreen();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('local database', () => {
  it('opens during startup and is reported in diagnostics', async () => {
    await renderRouter(routes, { initialUrl: '/settings' });
    expect(await screen.findByText('Ready · schema version 1')).toBeOnTheScreen();
    expect(useAppStore.getState().databaseInfo).toMatchObject({ name: 'smartsense.db' });
  });
});
