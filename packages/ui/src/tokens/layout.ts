import type { ViewStyle } from 'react-native';

/** 4-point spacing scale. */
export const spacing = {
  none: 0,
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export type SpacingToken = keyof typeof spacing;

export const radius = {
  none: 0,
  sm: 4,
  md: 8,
  lg: 12,
  xl: 16,
  full: 9999,
} as const;

export type RadiusToken = keyof typeof radius;

/** Component dimensions. Control heights meet the 44pt / 48dp minimum touch target. */
export const sizes = {
  controlMd: 48,
  controlLg: 56,
  /** Checkbox and radio indicator. */
  indicator: 22,
  /** Inner dot of a selected radio. */
  indicatorDot: 10,
  borderWidth: 1,
  focusBorderWidth: 2,
} as const;

export type SizeToken = keyof typeof sizes;

export type ElevationToken = 'none' | 'low' | 'medium' | 'high';

type ElevationStyle = Pick<
  ViewStyle,
  'elevation' | 'shadowColor' | 'shadowOffset' | 'shadowOpacity' | 'shadowRadius'
>;

/**
 * Elevation levels. `elevation` drives Android; the shadow properties drive iOS.
 */
export const elevation: Readonly<Record<ElevationToken, ElevationStyle>> = {
  none: {
    elevation: 0,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
  },
  low: {
    elevation: 1,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
  },
  medium: {
    elevation: 3,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
  },
  high: {
    elevation: 6,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 12,
  },
};
