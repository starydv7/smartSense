import { Text as RNText, type TextProps as RNTextProps, type TextStyle } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';
import type { ColorTokens } from '../tokens/colors';
import type { TextVariant } from '../tokens/typography';

export type TextColor = keyof Pick<
  ColorTokens,
  | 'textPrimary'
  | 'textSecondary'
  | 'textInverse'
  | 'primary'
  | 'onPrimary'
  | 'danger'
  | 'warning'
  | 'success'
>;

export interface TextProps extends RNTextProps {
  /** Typography style from the type scale. Defaults to `body`. */
  readonly variant?: TextVariant;
  /** Semantic color role. Defaults to `textPrimary`. */
  readonly color?: TextColor;
  readonly align?: TextStyle['textAlign'];
}

const headerVariants: ReadonlySet<TextVariant> = new Set(['display', 'title', 'heading']);

/**
 * Themed text. Heading variants (`display`, `title`, `heading`) are exposed to
 * screen readers with the `header` role unless another role is provided.
 */
export function Text({
  variant = 'body',
  color = 'textPrimary',
  align,
  style,
  accessibilityRole,
  ...rest
}: TextProps) {
  const theme = useTheme();
  const role = accessibilityRole ?? (headerVariants.has(variant) ? 'header' : undefined);
  return (
    <RNText
      accessibilityRole={role}
      style={[
        theme.typography[variant],
        { color: theme.colors[color] },
        align === undefined ? null : { textAlign: align },
        style,
      ]}
      {...rest}
    />
  );
}
