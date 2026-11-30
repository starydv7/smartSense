import { createContext, type ReactNode, useContext, useMemo } from 'react';
import { useColorScheme } from 'react-native';

import { type ColorScheme, getTheme, lightTheme, type Theme } from './theme';

const ThemeContext = createContext<Theme>(lightTheme);

export interface ThemeProviderProps {
  readonly children: ReactNode;
  /** Forces a color scheme. Defaults to the system setting. */
  readonly colorScheme?: ColorScheme;
  /** Supplies a fully custom theme, overriding `colorScheme`. */
  readonly theme?: Theme;
}

/** Provides the active theme to all `@smartsense/ui` components. */
export function ThemeProvider({ children, colorScheme, theme }: ThemeProviderProps) {
  const systemScheme = useColorScheme();
  const resolvedScheme: ColorScheme = colorScheme ?? (systemScheme === 'dark' ? 'dark' : 'light');
  const value = useMemo(() => theme ?? getTheme(resolvedScheme), [theme, resolvedScheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** Returns the active theme. Falls back to the light theme outside a provider. */
export function useTheme(): Theme {
  return useContext(ThemeContext);
}
