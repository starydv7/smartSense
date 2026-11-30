import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { useTheme } from '@smartsense/ui';

import { AppProviders } from '@/providers/AppProviders';
import { getStackScreenOptions } from '@/theme/navigation';

// Expo Router renders this boundary when any route under this layout throws.
export { AppErrorBoundary as ErrorBoundary } from '@/components/AppErrorBoundary';

function RootStack() {
  const theme = useTheme();
  return (
    <>
      <StatusBar style={theme.colorScheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={getStackScreenOptions(theme)}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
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
