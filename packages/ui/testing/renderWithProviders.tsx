import { render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { ThemePreference } from '@smartsense/types';

import { ThemeProvider } from '../src/theme/ThemeProvider';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 24, left: 0, right: 0, bottom: 16 },
};

/** Renders UI inside the providers every `@smartsense/ui` component expects. */
export function renderWithProviders(ui: ReactElement, preference: ThemePreference = 'light') {
  return render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ThemeProvider preference={preference}>{ui}</ThemeProvider>
    </SafeAreaProvider>,
  );
}
