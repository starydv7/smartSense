import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { type FieldChromeProps, fieldHint, FormField } from './FormField';
import { useInputFrameStyle } from './inputFrame';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeProvider';

export interface SelectOption<T extends string> {
  readonly label: string;
  readonly value: T;
}

export interface SelectProps<T extends string> extends FieldChromeProps {
  readonly options: readonly SelectOption<T>[];
  /** `null` when nothing is selected. */
  readonly value: T | null;
  readonly onChange: (value: T) => void;
  readonly placeholder?: string;
  /** Shows a spinner and blocks opening, e.g. while options load. */
  readonly loading?: boolean;
  readonly testID?: string;
}

/**
 * Basic single-choice select. Opens the options in a modal list, so it needs no
 * native picker dependency. The Android back button closes the list.
 */
export function Select<T extends string>({
  options,
  value,
  onChange,
  placeholder = 'Select an option',
  loading = false,
  testID,
  ...chrome
}: SelectProps<T>) {
  const { colors, spacing, radius, elevation } = useTheme();
  const [open, setOpen] = useState(false);
  const disabled = chrome.disabled ?? false;
  const frameStyle = useInputFrameStyle({
    focused: open,
    invalid: chrome.error !== undefined,
    disabled,
  });
  const selected = options.find((option) => option.value === value);
  const hint = fieldHint(chrome);

  return (
    <FormField {...chrome}>
      <Pressable
        testID={testID}
        accessibilityRole="combobox"
        accessibilityLabel={chrome.label}
        accessibilityValue={{ text: selected?.label ?? placeholder }}
        {...(hint === undefined ? {} : { accessibilityHint: hint })}
        accessibilityState={{ disabled: disabled || loading, expanded: open, busy: loading }}
        disabled={disabled || loading}
        onPress={() => setOpen(true)}
        style={frameStyle}
      >
        <Text style={styles.grow} color={selected === undefined ? 'textSecondary' : 'textPrimary'}>
          {selected?.label ?? placeholder}
        </Text>
        {loading ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <Text color="textSecondary" importantForAccessibility="no">
            ▾
          </Text>
        )}
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable
          accessibilityLabel="Close options"
          style={[styles.backdrop, { backgroundColor: colors.overlay, padding: spacing.xl }]}
          onPress={() => setOpen(false)}
        >
          <View
            accessibilityRole="menu"
            style={[
              styles.sheet,
              elevation.high,
              {
                backgroundColor: colors.surface,
                borderRadius: radius.lg,
                paddingVertical: spacing.sm,
              },
            ]}
          >
            <Text
              variant="heading"
              style={{ paddingHorizontal: spacing.lg, paddingVertical: spacing.sm }}
            >
              {chrome.label}
            </Text>
            <ScrollView>
              {options.map((option) => {
                const isSelected = option.value === value;
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="menuitem"
                    accessibilityLabel={option.label}
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => {
                      setOpen(false);
                      onChange(option.value);
                    }}
                    style={({ pressed }) => [
                      styles.option,
                      {
                        paddingHorizontal: spacing.lg,
                        paddingVertical: spacing.md,
                        backgroundColor: pressed ? colors.surfaceMuted : 'transparent',
                      },
                    ]}
                  >
                    <Text style={styles.grow} color={isSelected ? 'primary' : 'textPrimary'}>
                      {option.label}
                    </Text>
                    {isSelected ? (
                      <Text color="primary" importantForAccessibility="no">
                        ✓
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </FormField>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  backdrop: { flex: 1, justifyContent: 'center' },
  sheet: { maxHeight: '70%' },
  option: { flexDirection: 'row', alignItems: 'center' },
});
