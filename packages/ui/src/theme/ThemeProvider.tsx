import { createContext, type ReactNode, useContext, useMemo } from 'react';
import { useColorScheme } from 'react-native';

import type { ColorScheme, ThemePreference } from '@smartsense/types';

import { darkTheme, lightTheme, type Theme } from './theme';

const ThemeContext = createContext<Theme>(lightTheme);

export interface ThemeProviderProps {
  readonly children: ReactNode;
  /** Which theme to use. `system` (the default) follows the device appearance setting. */
  readonly preference?: ThemePreference;
  /** Application-specific themes, typically built with `extendTheme`. */
  readonly themes?: { readonly light: Theme; readonly dark: Theme };
}

const defaultThemes = { light: lightTheme, dark: darkTheme } as const;

/** Resolves a preference against the current system color scheme. */
export function resolveColorScheme(
  preference: ThemePreference,
  systemScheme: string | null | undefined,
): ColorScheme {
  if (preference !== 'system') return preference;
  return systemScheme === 'dark' ? 'dark' : 'light';
}

/** Provides the active theme to all `@smartsense/ui` components. */
export function ThemeProvider({
  children,
  preference = 'system',
  themes = defaultThemes,
}: ThemeProviderProps) {
  const systemScheme = useColorScheme();
  const scheme = resolveColorScheme(preference, systemScheme);
  const value = useMemo(() => themes[scheme], [themes, scheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** Returns the active theme. Falls back to the light theme outside a provider. */
export function useTheme(): Theme {
  return useContext(ThemeContext);
}
