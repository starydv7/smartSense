import type { ErrorBoundaryProps } from 'expo-router';
import { useEffect } from 'react';

import { ErrorView, Screen } from '@smartsense/ui';

import { reportError } from '@/services/errorReporting';

/**
 * Route-level error boundary. Expo Router renders it when a route inside the layout
 * that exports it throws while rendering. The error is reported centrally; the user
 * sees a friendly message rather than technical details.
 */
export function AppErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    reportError(error, { source: 'route' });
  }, [error]);

  return (
    <Screen>
      <ErrorView
        message="This screen could not be displayed. Please try again."
        onRetry={() => void retry()}
      />
    </Screen>
  );
}
