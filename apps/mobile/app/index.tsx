import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Screen, Text, useTheme } from '@smartsense/ui';

import { InfoCard } from '@/components/InfoCard';
import { InfoRow } from '@/components/InfoRow';
import { APP_NAME, APP_TAGLINE, WORKSPACE_PACKAGES } from '@/constants/app';
import { usePlatformInfo } from '@/hooks/usePlatformInfo';
import { useAppConfig } from '@/providers/AppBootstrap';
import { runWorkspaceCheck } from '@/services/workspaceCheck';
import { useConnectivity } from '@/state/appStore';
import { formatConnectivity } from '@/utils/formatConnectivity';
import { formatPlatform } from '@/utils/formatPlatform';

export default function HomeScreen() {
  const { colors, spacing, radius } = useTheme();
  const router = useRouter();
  const platformInfo = usePlatformInfo();
  const config = useAppConfig();
  const connectivity = useConnectivity();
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
          style={[
            styles.badge,
            {
              backgroundColor: colors.primary,
              borderRadius: radius.full,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.xs,
            },
          ]}
        >
          <Text variant="caption" color="onPrimary">
            Foundation · v0.1
          </Text>
        </View>
        <Text variant="display">{APP_NAME}</Text>
        <Text color="textSecondary">{APP_TAGLINE}</Text>
      </View>

      <InfoCard title="Environment" testID="environment-card">
        <InfoRow label="Platform" value={formatPlatform(platformInfo)} />
        <InfoRow label="App environment" value={config.appEnv} />
        <InfoRow label="Network" value={formatConnectivity(connectivity)} />
      </InfoCard>

      <InfoCard title="Workspace packages" testID="packages-card">
        {WORKSPACE_PACKAGES.map((pkg) => (
          <InfoRow key={pkg.name} label={pkg.name} value={pkg.role} />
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
        <Button
          title="Start CHW survey"
          onPress={() => router.push('/survey')}
          fullWidth
          size="large"
        />
        <Button
          title="Settings"
          variant="secondary"
          onPress={() => router.push('/settings')}
          fullWidth
        />
        <Button
          title="UI components"
          variant="secondary"
          onPress={() => router.push('/ui-catalog')}
          fullWidth
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  badge: { alignSelf: 'flex-start' },
});
