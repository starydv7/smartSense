import type { ColorScheme } from '@smartsense/types';

import { type ColorTokens, darkColors, lightColors } from '../tokens/colors';
import { elevation, radius, sizes, spacing } from '../tokens/layout';
import { typography } from '../tokens/typography';

export interface Theme {
  readonly colorScheme: ColorScheme;
  readonly colors: ColorTokens;
  readonly typography: typeof typography;
  readonly spacing: typeof spacing;
  readonly radius: typeof radius;
  readonly sizes: typeof sizes;
  readonly elevation: typeof elevation;
}

export const lightTheme: Theme = {
  colorScheme: 'light',
  colors: lightColors,
  typography,
  spacing,
  radius,
  sizes,
  elevation,
};

export const darkTheme: Theme = {
  colorScheme: 'dark',
  colors: darkColors,
  typography,
  spacing,
  radius,
  sizes,
  elevation,
};

export function getTheme(colorScheme: ColorScheme): Theme {
  return colorScheme === 'dark' ? darkTheme : lightTheme;
}

/** Partial token overrides an application can apply on top of a base theme. */
export interface ThemeOverrides {
  readonly colors?: Partial<ColorTokens>;
}

/**
 * Creates an application-specific theme from a base theme, for example to apply a
 * brand color. Only colors are overridable so spacing, type scale and sizing stay
 * consistent across SmartSense applications.
 */
export function extendTheme(base: Theme, overrides: ThemeOverrides): Theme {
  return { ...base, colors: { ...base.colors, ...overrides.colors } };
}
