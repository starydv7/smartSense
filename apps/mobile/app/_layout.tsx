import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';

import { useTheme } from '@smartsense/ui';

import { AppProviders } from '@/providers/AppProviders';
import { reportError } from '@/services/errorReporting';
import { getStackScreenOptions } from '@/theme/navigation';

// Expo Router renders this boundary when any route under this layout throws.
export { AppErrorBoundary as ErrorBoundary } from '@/components/AppErrorBoundary';

function RootStack() {
  const theme = useTheme();

  // Match the native root view to the theme so screen transitions and the keyboard
  // never reveal a mismatched background.
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(theme.colors.background).catch((error: unknown) =>
      reportError(error, { source: 'SystemUI.setBackgroundColorAsync' }),
    );
  }, [theme.colors.background]);

  return (
    <>
      <StatusBar style={theme.colorScheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={getStackScreenOptions(theme)}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="settings" options={{ title: 'Settings' }} />
        <Stack.Screen name="survey" options={{ title: 'CHW survey' }} />
        <Stack.Screen name="ui-catalog" options={{ title: 'UI components' }} />
        <Stack.Screen name="+not-found" options={{ title: 'Not found' }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <AppProviders>
      <RootStack />
    </AppProviders>
  );
}
