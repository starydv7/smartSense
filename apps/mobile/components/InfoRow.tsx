import { View } from 'react-native';

import { Text, useTheme } from '@smartsense/ui';

export interface InfoRowProps {
  readonly label: string;
  readonly value: string;
}

/** Label/value pair used inside an `InfoCard`. */
export function InfoRow({ label, value }: InfoRowProps) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.xxs }}>
      <Text variant="label">{label}</Text>
      <Text variant="caption" color="textSecondary">
        {value}
      </Text>
    </View>
  );
}
