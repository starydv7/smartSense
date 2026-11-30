import { Pressable, StyleSheet, View } from 'react-native';

import { ValidationMessage } from './FormField';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeProvider';

export interface CheckboxProps {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly description?: string;
  readonly error?: string;
  readonly disabled?: boolean;
  readonly testID?: string;
}

/** Labelled checkbox. The whole row is the touch target. */
export function Checkbox({
  label,
  checked,
  onChange,
  description,
  error,
  disabled = false,
  testID,
}: CheckboxProps) {
  const { colors, spacing, radius, sizes } = useTheme();
  const borderColor =
    error !== undefined ? colors.danger : checked ? colors.primary : colors.border;

  return (
    <View style={{ gap: spacing.xs }}>
      <Pressable
        testID={testID}
        accessibilityRole="checkbox"
        accessibilityLabel={label}
        {...(error === undefined && description === undefined
          ? {}
          : { accessibilityHint: error ?? description })}
        accessibilityState={{ checked, disabled }}
        disabled={disabled}
        onPress={() => onChange(!checked)}
        style={[styles.row, { gap: spacing.md, minHeight: sizes.controlMd }]}
      >
        <View
          style={[
            styles.box,
            {
              width: sizes.indicator,
              height: sizes.indicator,
              borderRadius: radius.sm,
              borderWidth: sizes.focusBorderWidth,
              borderColor: disabled ? colors.onDisabled : borderColor,
              backgroundColor: checked
                ? disabled
                  ? colors.onDisabled
                  : colors.primary
                : 'transparent',
            },
          ]}
        >
          {checked ? (
            <Text variant="caption" color="onPrimary" importantForAccessibility="no">
              ✓
            </Text>
          ) : null}
        </View>
        <View style={styles.text}>
          <Text color={disabled ? 'textSecondary' : 'textPrimary'}>{label}</Text>
          {description === undefined ? null : (
            <Text variant="caption" color="textSecondary">
              {description}
            </Text>
          )}
        </View>
      </Pressable>
      {error === undefined ? null : <ValidationMessage>{error}</ValidationMessage>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  box: { alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1 },
});
