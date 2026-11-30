import { useRouter } from 'expo-router';

import { ErrorView, Screen } from '@smartsense/ui';

/** Fallback for unknown routes, including unrecognized deep links. */
export default function NotFoundScreen() {
  const router = useRouter();
  return (
    <Screen edges={['bottom', 'left', 'right']}>
      <ErrorView
        title="Page not found"
        message="This link does not match any screen in SmartSense."
        retryLabel="Go to home"
        onRetry={() => router.replace('/')}
      />
    </Screen>
  );
}
