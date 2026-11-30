import {
  ActivityIndicator,
  type GestureResponderEvent,
  Pressable,
  type PressableProps,
  type StyleProp,
  StyleSheet,
  type ViewStyle,
} from 'react-native';

import { Text } from './Text';
import { useTheme } from '../theme/ThemeProvider';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';
export type ButtonSize = 'medium' | 'large';

export interface ButtonProps extends Omit<PressableProps, 'children' | 'style' | 'onPress'> {
  /** Visible label. Also used as the accessibility label unless one is provided. */
  readonly title: string;
  readonly onPress?: (event: GestureResponderEvent) => void;
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  /** Shows a spinner and blocks presses. */
  readonly loading?: boolean;
  readonly fullWidth?: boolean;
  readonly style?: StyleProp<ViewStyle>;
}

/** Accessible, themed button with primary, secondary and ghost variants. */
export function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'medium',
  loading = false,
  disabled = false,
  fullWidth = false,
  style,
  accessibilityLabel,
  ...rest
}: ButtonProps) {
  const { colors, spacing, radius, sizes } = useTheme();
  const inactive = disabled === true || loading;

  const background = {
    primary: { idle: colors.primary, pressed: colors.primaryPressed, text: colors.onPrimary },
    secondary: {
      idle: colors.secondary,
      pressed: colors.secondaryPressed,
      text: colors.onSecondary,
    },
    ghost: { idle: 'transparent', pressed: colors.surfaceMuted, text: colors.primary },
  }[variant];

  const textColor = inactive ? colors.onDisabled : background.text;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        {
          borderRadius: radius.md,
          paddingHorizontal: size === 'large' ? spacing.xl : spacing.lg,
          minHeight: size === 'large' ? sizes.controlLg : sizes.controlMd,
          backgroundColor: inactive
            ? variant === 'ghost'
              ? 'transparent'
              : colors.disabled
            : pressed
              ? background.pressed
              : background.idle,
        },
        fullWidth ? styles.fullWidth : null,
        style,
      ]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={textColor} testID="button-loading-indicator" />
      ) : (
        <Text variant="label" style={{ color: textColor }}>
          {title}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  fullWidth: {
    alignSelf: 'stretch',
  },
});
