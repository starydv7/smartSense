import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Text } from './Text';
import { useTheme } from '../theme/ThemeProvider';

export interface LoadingStateProps {
  /** Optional text shown under the spinner and announced to screen readers. */
  readonly message?: string;
  readonly testID?: string;
}

/** Centered spinner for screens or sections that are loading. */
export function LoadingState({ message, testID }: LoadingStateProps) {
  const { colors, spacing } = useTheme();
  return (
    <View
      testID={testID}
      style={[styles.root, { gap: spacing.md, padding: spacing.xl }]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={message ?? 'Loading'}
      accessibilityState={{ busy: true }}
    >
      <ActivityIndicator size="large" color={colors.primary} />
      {message === undefined ? null : (
        <Text color="textSecondary" align="center">
          {message}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
