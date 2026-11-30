import type { ErrorBoundaryProps } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { toAppError } from '@smartsense/core';
import { Button, Screen, Text, useTheme } from '@smartsense/ui';

import { logger } from '@/services/logger';

/**
 * Route-level error boundary. Expo Router renders this when a route in the
 * layout that exports it throws during rendering. Errors are logged through
 * the app logger so a crash-reporting sink can be added in one place.
 */
export function AppErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const { spacing } = useTheme();
  const appError = toAppError(error);

  useEffect(() => {
    logger.error('Unhandled render error', { code: appError.code, message: appError.message });
  }, [appError.code, appError.message]);

  return (
    <Screen>
      <View style={{ flex: 1, justifyContent: 'center', gap: spacing.lg }}>
        <Text variant="title">Something went wrong</Text>
        <Text color="textSecondary">{appError.message}</Text>
        <Button title="Try again" onPress={() => void retry()} />
      </View>
    </Screen>
  );
}
