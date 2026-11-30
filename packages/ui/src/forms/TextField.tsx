import { type ComponentRef, type ReactNode, type Ref, useState } from 'react';
import { ActivityIndicator, StyleSheet, TextInput, type TextInputProps, View } from 'react-native';

import { type FieldChromeProps, fieldHint, FormField } from './FormField';
import { useInputFrameStyle } from './inputFrame';
import { useTheme } from '../theme/ThemeProvider';

export interface TextFieldProps
  extends FieldChromeProps, Omit<TextInputProps, 'style' | 'editable' | 'placeholderTextColor'> {
  /** Shows a spinner and makes the field read-only, e.g. while a value is being looked up. */
  readonly loading?: boolean;
  /** Element rendered at the end of the input, such as an action button. */
  readonly trailing?: ReactNode;
  readonly ref?: Ref<ComponentRef<typeof TextInput>>;
}

/** Labelled, themed single-line text input with helper, error, disabled and loading states. */
export function TextField({
  label,
  helperText,
  error,
  required,
  disabled = false,
  loading = false,
  containerStyle,
  trailing,
  onFocus,
  onBlur,
  ref,
  ...inputProps
}: TextFieldProps) {
  const { colors, typography } = useTheme();
  const [focused, setFocused] = useState(false);
  const frameStyle = useInputFrameStyle({ focused, invalid: error !== undefined, disabled });
  const hint = fieldHint({ error, helperText });

  return (
    <FormField
      label={label}
      required={required ?? false}
      disabled={disabled}
      {...(helperText === undefined ? {} : { helperText })}
      {...(error === undefined ? {} : { error })}
      {...(containerStyle === undefined ? {} : { containerStyle })}
    >
      <View style={frameStyle}>
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          {...(hint === undefined ? {} : { accessibilityHint: hint })}
          accessibilityState={{ disabled, busy: loading }}
          editable={!disabled && !loading}
          placeholderTextColor={colors.placeholder}
          style={[styles.input, { color: colors.textPrimary, fontSize: typography.body.fontSize }]}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          {...inputProps}
        />
        {loading ? <ActivityIndicator color={colors.primary} testID="field-loading" /> : trailing}
      </View>
    </FormField>
  );
}

const styles = StyleSheet.create({
  input: { flex: 1, alignSelf: 'stretch' },
});
