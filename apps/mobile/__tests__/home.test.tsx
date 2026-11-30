import { fireEvent, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';

import RootLayout from '../app/_layout';
import HomeScreen from '../app/index';

describe('SmartSense app shell', () => {
  it('renders the home route through Expo Router with shared UI components', async () => {
    await renderRouter({ _layout: RootLayout, index: HomeScreen }, { initialUrl: '/' });

    expect(screen).toHavePathname('/');
    expect(screen.getByRole('header', { name: 'SmartSense' })).toBeOnTheScreen();
    expect(screen.getByText('@smartsense/ui')).toBeOnTheScreen();
    expect(screen.getByText(/Android · API/)).toBeOnTheScreen();
  });

  it('runs the workspace check from the shared Button', async () => {
    await renderRouter({ _layout: RootLayout, index: HomeScreen }, { initialUrl: '/' });

    await fireEvent.press(screen.getByRole('button', { name: 'Run workspace check' }));

    expect(
      await screen.findByText('All 3 runtime packages loaded. Types verified at build time.'),
    ).toBeOnTheScreen();
  });
});
