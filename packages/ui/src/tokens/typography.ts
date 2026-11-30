import type { TextStyle } from 'react-native';

export const fontWeights = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
} as const satisfies Record<string, TextStyle['fontWeight']>;

export type TextVariant = 'display' | 'title' | 'heading' | 'body' | 'label' | 'caption';

export interface TypographyStyle {
  readonly fontSize: number;
  readonly lineHeight: number;
  readonly fontWeight: (typeof fontWeights)[keyof typeof fontWeights];
  readonly letterSpacing?: number;
}

/** Type scale. Uses the platform system font; no custom fonts are bundled. */
export const typography: Readonly<Record<TextVariant, TypographyStyle>> = {
  display: { fontSize: 34, lineHeight: 40, fontWeight: fontWeights.bold, letterSpacing: -0.5 },
  title: { fontSize: 26, lineHeight: 32, fontWeight: fontWeights.bold, letterSpacing: -0.25 },
  heading: { fontSize: 20, lineHeight: 26, fontWeight: fontWeights.semibold },
  body: { fontSize: 16, lineHeight: 24, fontWeight: fontWeights.regular },
  label: { fontSize: 15, lineHeight: 20, fontWeight: fontWeights.semibold, letterSpacing: 0.1 },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: fontWeights.regular },
};
