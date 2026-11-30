import { useState } from 'react';
import { Pressable } from 'react-native';

import { TextField, type TextFieldProps } from './TextField';
import { Text } from '../components/Text';
import { useTheme } from '../theme/ThemeProvider';

export type PasswordFieldProps = Omit<
  TextFieldProps,
  'secureTextEntry' | 'trailing' | 'autoCorrect' | 'keyboardType'
>;

/** Text field for secrets, with a show/hide toggle. Autocorrect and capitalization are off. */
export function PasswordField({ disabled = false, ...props }: PasswordFieldProps) {
  const { spacing } = useTheme();
  const [visible, setVisible] = useState(false);
  return (
    <TextField
      autoCapitalize="none"
      autoComplete="password"
      textContentType="password"
      {...props}
      disabled={disabled}
      autoCorrect={false}
      secureTextEntry={!visible}
      trailing={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={visible ? 'Hide password' : 'Show password'}
          disabled={disabled}
          hitSlop={spacing.sm}
          onPress={() => setVisible((current) => !current)}
        >
          <Text variant="caption" color="primary">
            {visible ? 'Hide' : 'Show'}
          </Text>
        </Pressable>
      }
    />
  );
}
