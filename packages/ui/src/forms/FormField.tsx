import type { ReactNode } from 'react';
import { type StyleProp, View, type ViewStyle } from 'react-native';

import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeProvider';

export interface FieldLabelProps {
  readonly children: string;
  readonly required?: boolean;
  readonly disabled?: boolean;
  readonly nativeID?: string;
}

/** Field label. Required fields show an asterisk, announced as "required". */
export function FieldLabel({
  children,
  required = false,
  disabled = false,
  nativeID,
}: FieldLabelProps) {
  return (
    <Text
      variant="label"
      color={disabled ? 'textSecondary' : 'textPrimary'}
      {...(nativeID === undefined ? {} : { nativeID })}
    >
      {children}
      {required ? (
        <Text variant="label" color="danger" accessibilityLabel="required">
          {' *'}
        </Text>
      ) : null}
    </Text>
  );
}

export interface ValidationMessageProps {
  readonly children: string;
  readonly testID?: string;
}

/** Inline validation error, announced to screen readers when it appears. */
export function ValidationMessage({ children, testID }: ValidationMessageProps) {
  return (
    <Text
      variant="caption"
      color="danger"
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      {...(testID === undefined ? {} : { testID })}
    >
      {children}
    </Text>
  );
}

/** Props shared by every labelled form control. */
export interface FieldChromeProps {
  readonly label: string;
  /** Guidance shown under the control when there is no error. */
  readonly helperText?: string;
  /** Validation message. When set, the control is shown in its error state. */
  readonly error?: string;
  readonly required?: boolean;
  readonly disabled?: boolean;
  readonly containerStyle?: StyleProp<ViewStyle>;
}

export interface FormFieldProps extends FieldChromeProps {
  readonly children: ReactNode;
}

/** Lays out a label, a control, and its helper or validation text. */
export function FormField({
  label,
  helperText,
  error,
  required = false,
  disabled = false,
  containerStyle,
  children,
}: FormFieldProps) {
  const { spacing } = useTheme();
  return (
    <View style={[{ gap: spacing.xs }, containerStyle]}>
      <FieldLabel required={required} disabled={disabled}>
        {label}
      </FieldLabel>
      {children}
      {error !== undefined ? (
        <ValidationMessage>{error}</ValidationMessage>
      ) : helperText !== undefined ? (
        <Text variant="caption" color="textSecondary">
          {helperText}
        </Text>
      ) : null}
    </View>
  );
}

/** Accessibility hint for a control: the error if present, otherwise the helper text. */
export function fieldHint({
  error,
  helperText,
}: {
  readonly error?: string | undefined;
  readonly helperText?: string | undefined;
}): string | undefined {
  return error ?? helperText;
}
