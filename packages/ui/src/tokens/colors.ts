/** Raw color palette. Prefer semantic theme colors in components. */
export const palette = {
  white: '#FFFFFF',
  black: '#000000',
  gray50: '#F8FAFC',
  gray100: '#F1F5F9',
  gray200: '#E2E8F0',
  gray300: '#CBD5E1',
  gray400: '#94A3B8',
  gray500: '#64748B',
  gray600: '#475569',
  gray700: '#334155',
  gray800: '#1E293B',
  gray900: '#0F172A',
  gray950: '#020617',
  teal300: '#5EEAD4',
  teal400: '#2DD4BF',
  teal500: '#14B8A6',
  teal600: '#0D9488',
  teal700: '#0F766E',
  teal900: '#134E4A',
  red400: '#F87171',
  red600: '#DC2626',
  amber400: '#FBBF24',
  amber600: '#D97706',
  green400: '#4ADE80',
  green600: '#16A34A',
} as const;

/** Semantic color roles used by components. */
export interface ColorTokens {
  readonly background: string;
  readonly surface: string;
  readonly surfaceMuted: string;
  readonly border: string;
  readonly textPrimary: string;
  readonly textSecondary: string;
  readonly textInverse: string;
  readonly primary: string;
  readonly primaryPressed: string;
  readonly onPrimary: string;
  readonly secondary: string;
  readonly secondaryPressed: string;
  readonly onSecondary: string;
  readonly danger: string;
  readonly warning: string;
  readonly success: string;
  readonly disabled: string;
  readonly onDisabled: string;
  readonly placeholder: string;
  /** Scrim behind modals and sheets. */
  readonly overlay: string;
}

export const lightColors: ColorTokens = {
  background: palette.gray50,
  surface: palette.white,
  surfaceMuted: palette.gray100,
  border: palette.gray200,
  textPrimary: palette.gray900,
  textSecondary: palette.gray600,
  textInverse: palette.white,
  primary: palette.teal700,
  primaryPressed: palette.teal900,
  onPrimary: palette.white,
  secondary: palette.gray100,
  secondaryPressed: palette.gray200,
  onSecondary: palette.gray900,
  danger: palette.red600,
  warning: palette.amber600,
  success: palette.green600,
  disabled: palette.gray200,
  onDisabled: palette.gray500,
  placeholder: palette.gray500,
  overlay: 'rgba(2, 6, 23, 0.5)',
};

export const darkColors: ColorTokens = {
  background: palette.gray950,
  surface: palette.gray900,
  surfaceMuted: palette.gray800,
  border: palette.gray700,
  textPrimary: palette.gray50,
  textSecondary: palette.gray400,
  textInverse: palette.gray900,
  primary: palette.teal400,
  primaryPressed: palette.teal300,
  onPrimary: palette.gray950,
  secondary: palette.gray800,
  secondaryPressed: palette.gray700,
  onSecondary: palette.gray50,
  danger: palette.red400,
  warning: palette.amber400,
  success: palette.green400,
  disabled: palette.gray800,
  onDisabled: palette.gray500,
  placeholder: palette.gray500,
  overlay: 'rgba(0, 0, 0, 0.6)',
};
