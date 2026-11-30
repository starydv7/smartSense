import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text, useTheme } from '@smartsense/ui';

export interface InfoCardProps {
  readonly title: string;
  readonly children: ReactNode;
  readonly testID?: string;
}

/** App-level surface card built from shared theme tokens. */
export function InfoCard({ title, children, testID }: InfoCardProps) {
  const { colors, spacing, radius, elevation } = useTheme();
  return (
    <View
      testID={testID}
      style={[
        styles.card,
        elevation.low,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderRadius: radius.lg,
          padding: spacing.lg,
          gap: spacing.md,
        },
      ]}
    >
      <Text variant="heading">{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth },
});
