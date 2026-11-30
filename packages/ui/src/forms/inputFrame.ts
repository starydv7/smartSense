import type { ViewStyle } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';

export interface InputFrameState {
  readonly focused?: boolean;
  readonly invalid?: boolean;
  readonly disabled?: boolean;
}

/** Border, background and sizing shared by text inputs and the select trigger. */
export function useInputFrameStyle({
  focused = false,
  invalid = false,
  disabled = false,
}: InputFrameState): ViewStyle {
  const { colors, radius, sizes, spacing } = useTheme();
  return {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: sizes.controlMd,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
    borderRadius: radius.md,
    borderWidth: focused || invalid ? sizes.focusBorderWidth : sizes.borderWidth,
    borderColor: invalid ? colors.danger : focused ? colors.primary : colors.border,
    backgroundColor: disabled ? colors.disabled : colors.surface,
  };
}
