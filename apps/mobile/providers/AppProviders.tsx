import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider } from '@smartsense/ui';

export interface AppProvidersProps {
  readonly children: ReactNode;
}

/** Single place to compose app-wide providers. Add new providers here. */
export function AppProviders({ children }: AppProvidersProps) {
  return (
    <SafeAreaProvider>
      <ThemeProvider>{children}</ThemeProvider>
    </SafeAreaProvider>
  );
}
