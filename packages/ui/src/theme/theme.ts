import { type ColorTokens, darkColors, lightColors } from '../tokens/colors';
import { elevation, radius, spacing } from '../tokens/layout';
import { typography } from '../tokens/typography';

export type ColorScheme = 'light' | 'dark';

export interface Theme {
  readonly colorScheme: ColorScheme;
  readonly colors: ColorTokens;
  readonly typography: typeof typography;
  readonly spacing: typeof spacing;
  readonly radius: typeof radius;
  readonly elevation: typeof elevation;
}

export const lightTheme: Theme = {
  colorScheme: 'light',
  colors: lightColors,
  typography,
  spacing,
  radius,
  elevation,
};

export const darkTheme: Theme = {
  colorScheme: 'dark',
  colors: darkColors,
  typography,
  spacing,
  radius,
  elevation,
};

export function getTheme(colorScheme: ColorScheme): Theme {
  return colorScheme === 'dark' ? darkTheme : lightTheme;
}
