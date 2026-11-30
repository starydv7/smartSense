import type { ReactNode } from 'react';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';

import { ErrorBoundary, ErrorView, Screen, ThemeProvider } from '@smartsense/ui';

import { useConnectivitySync } from '@/hooks/useConnectivitySync';
import { useLifecycleLogging } from '@/hooks/useLifecycleLogging';
import { reportError } from '@/services/errorReporting';
import { useThemePreference } from '@/state/appStore';

import { AppBootstrap } from './AppBootstrap';

export interface AppProvidersProps {
  readonly children: ReactNode;
}

/**
 * Single place to compose app-wide providers and services.
 * Order: safe area -> theme -> error boundary -> bootstrap gate.
 */
export function AppProviders({ children }: AppProvidersProps) {
  const themePreference = useThemePreference();
  useConnectivitySync();
  useLifecycleLogging();

  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <ThemeProvider preference={themePreference}>
        <ErrorBoundary
          onError={(error, info) =>
            reportError(error, { source: 'AppProviders', componentStack: info.componentStack })
          }
          fallback={({ reset }) => (
            <Screen>
              <ErrorView message="SmartSense hit an unexpected problem." onRetry={reset} />
            </Screen>
          )}
        >
          <AppBootstrap>{children}</AppBootstrap>
        </ErrorBoundary>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
