import type { Theme } from '@smartsense/ui';

/** Maps the shared UI theme onto Expo Router stack screen options. */
export function getStackScreenOptions(theme: Theme) {
  return {
    headerStyle: { backgroundColor: theme.colors.surface },
    headerTintColor: theme.colors.textPrimary,
    headerShadowVisible: false,
    contentStyle: { backgroundColor: theme.colors.background },
  } as const;
}
