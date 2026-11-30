import { Pressable, StyleSheet, View } from 'react-native';

import { type FieldChromeProps, FormField } from './FormField';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeProvider';

export interface RadioOption<T extends string> {
  readonly label: string;
  readonly value: T;
  readonly description?: string;
  readonly disabled?: boolean;
}

export interface RadioGroupProps<T extends string> extends FieldChromeProps {
  readonly options: readonly RadioOption<T>[];
  /** `null` when nothing is selected. */
  readonly value: T | null;
  readonly onChange: (value: T) => void;
}

/** Labelled group of mutually exclusive options. */
export function RadioGroup<T extends string>({
  options,
  value,
  onChange,
  ...chrome
}: RadioGroupProps<T>) {
  const { colors, spacing, radius, sizes } = useTheme();
  const groupDisabled = chrome.disabled ?? false;

  return (
    <FormField {...chrome}>
      <View accessibilityRole="radiogroup" accessibilityLabel={chrome.label}>
        {options.map((option) => {
          const selected = option.value === value;
          const disabled = groupDisabled || option.disabled === true;
          const ringColor = disabled
            ? colors.onDisabled
            : chrome.error !== undefined
              ? colors.danger
              : selected
                ? colors.primary
                : colors.border;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              {...(option.description === undefined
                ? {}
                : { accessibilityHint: option.description })}
              accessibilityState={{ checked: selected, disabled }}
              disabled={disabled}
              onPress={() => {
                if (!selected) onChange(option.value);
              }}
              style={[styles.row, { gap: spacing.md, minHeight: sizes.controlMd }]}
            >
              <View
                style={[
                  styles.ring,
                  {
                    width: sizes.indicator,
                    height: sizes.indicator,
                    borderRadius: radius.full,
                    borderWidth: sizes.focusBorderWidth,
                    borderColor: ringColor,
                  },
                ]}
              >
                {selected ? (
                  <View
                    style={{
                      width: sizes.indicatorDot,
                      height: sizes.indicatorDot,
                      borderRadius: radius.full,
                      backgroundColor: ringColor,
                    }}
                  />
                ) : null}
              </View>
              <View style={styles.text}>
                <Text color={disabled ? 'textSecondary' : 'textPrimary'}>{option.label}</Text>
                {option.description === undefined ? null : (
                  <Text variant="caption" color="textSecondary">
                    {option.description}
                  </Text>
                )}
              </View>
            </Pressable>
          );
        })}
      </View>
    </FormField>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  ring: { alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1 },
});
