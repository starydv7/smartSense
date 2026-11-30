import { useAppLifecycleState } from '@smartsense/platform';
import type { ThemePreference } from '@smartsense/types';
import { RadioGroup, Screen, useTheme } from '@smartsense/ui';

import { InfoCard } from '@/components/InfoCard';
import { InfoRow } from '@/components/InfoRow';
import { useAppConfig } from '@/providers/AppBootstrap';
import {
  useAppStore,
  useConnectivity,
  useDatabaseInfo,
  useThemePreference,
} from '@/state/appStore';
import { formatConnectivity, formatReachability } from '@/utils/formatConnectivity';

const themeOptions = [
  { label: 'System', value: 'system', description: 'Follow the device appearance setting' },
  { label: 'Light', value: 'light' },
  { label: 'Dark', value: 'dark' },
] as const satisfies readonly { label: string; value: ThemePreference; description?: string }[];

export default function SettingsScreen() {
  const { spacing } = useTheme();
  const themePreference = useThemePreference();
  const setThemePreference = useAppStore((state) => state.setThemePreference);
  const connectivity = useConnectivity();
  const appState = useAppLifecycleState();
  const config = useAppConfig();
  const databaseInfo = useDatabaseInfo();

  return (
    <Screen
      scrollable
      edges={['bottom', 'left', 'right']}
      contentContainerStyle={{ gap: spacing.xl }}
    >
      <InfoCard title="Appearance">
        <RadioGroup
          label="Theme"
          helperText="Applies immediately. Resets to System when the app restarts."
          options={themeOptions}
          value={themePreference}
          onChange={setThemePreference}
        />
      </InfoCard>

      <InfoCard title="Diagnostics" testID="diagnostics-card">
        <InfoRow label="Network" value={formatConnectivity(connectivity)} />
        <InfoRow label="Internet (reported by the OS)" value={formatReachability(connectivity)} />
        <InfoRow label="App state" value={appState} />
        <InfoRow label="App environment" value={config.appEnv} />
        <InfoRow label="Log level" value={config.logLevel} />
        <InfoRow
          label="Local database"
          value={
            databaseInfo === null
              ? 'Not open'
              : `Ready · schema version ${databaseInfo.schemaVersion}`
          }
        />
      </InfoCard>
    </Screen>
  );
}
