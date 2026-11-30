import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Screen, Text, useTheme } from '@smartsense/ui';

import { InfoCard } from '@/components/InfoCard';
import { APP_NAME, APP_TAGLINE, WORKSPACE_PACKAGES } from '@/constants/app';
import { env } from '@/constants/env';
import { usePlatformInfo } from '@/hooks/usePlatformInfo';
import { runWorkspaceCheck } from '@/services/workspaceCheck';
import { formatPlatform } from '@/utils/formatPlatform';

export default function HomeScreen() {
  const { colors, spacing, radius } = useTheme();
  const platformInfo = usePlatformInfo();
  const [checkMessage, setCheckMessage] = useState<string | null>(null);

  const handleCheck = () => {
    const result = runWorkspaceCheck();
    setCheckMessage(
      result.ok
        ? `All ${result.value.loaded.length} runtime packages loaded. Types verified at build time.`
        : `Check failed: ${result.error.message}`,
    );
  };

  return (
    <Screen scrollable contentContainerStyle={{ gap: spacing.xl }}>
      <View style={{ gap: spacing.sm }}>
        <View
          style={[styles.badge, { backgroundColor: colors.primary, borderRadius: radius.full }]}
        >
          <Text variant="caption" color="onPrimary">
            Milestone 1 · Foundation
          </Text>
        </View>
        <Text variant="display">{APP_NAME}</Text>
        <Text color="textSecondary">{APP_TAGLINE}</Text>
      </View>

      <InfoCard title="Environment" testID="environment-card">
        <Row label="Platform" value={formatPlatform(platformInfo)} />
        <Row label="App environment" value={env.appEnv} />
      </InfoCard>

      <InfoCard title="Workspace packages" testID="packages-card">
        {WORKSPACE_PACKAGES.map((pkg) => (
          <Row key={pkg.name} label={pkg.name} value={pkg.role} />
        ))}
      </InfoCard>

      <View style={{ gap: spacing.md }}>
        <Button title="Run workspace check" onPress={handleCheck} fullWidth size="large" />
        {checkMessage === null ? null : (
          <Text
            accessibilityLiveRegion="polite"
            color={checkMessage.startsWith('Check failed') ? 'danger' : 'success'}
            align="center"
          >
            {checkMessage}
          </Text>
        )}
      </View>
    </Screen>
  );
}

function Row({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <View style={styles.row}>
      <Text variant="label">{label}</Text>
      <Text variant="caption" color="textSecondary">
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4 },
  row: { gap: 2 },
});
