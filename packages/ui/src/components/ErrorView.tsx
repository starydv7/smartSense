import { StyleSheet, View } from 'react-native';

import { Button } from './Button';
import { Text } from './Text';
import { useTheme } from '../theme/ThemeProvider';

export interface ErrorViewProps {
  readonly title?: string;
  /** User-facing explanation. Do not pass raw technical errors or sensitive data. */
  readonly message: string;
  /** Shows a retry button when provided. */
  readonly onRetry?: () => void;
  readonly retryLabel?: string;
  readonly testID?: string;
}

/** User-friendly error presentation for failed screens or sections. */
export function ErrorView({
  title = 'Something went wrong',
  message,
  onRetry,
  retryLabel = 'Try again',
  testID,
}: ErrorViewProps) {
  const { spacing } = useTheme();
  return (
    <View testID={testID} style={[styles.root, { gap: spacing.lg, padding: spacing.xl }]}>
      <Text variant="title">{title}</Text>
      <Text color="textSecondary" accessibilityRole="alert">
        {message}
      </Text>
      {onRetry === undefined ? null : <Button title={retryLabel} onPress={onRetry} />}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'center' },
});
