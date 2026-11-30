import { useAppLifecycle } from '@smartsense/platform';

import { logger } from '@/services/logger';

/** Records application state transitions in the debug log. */
export function useLifecycleLogging(): void {
  useAppLifecycle({
    onChange: (next, previous) => logger.debug('App state changed', { from: previous, to: next }),
  });
}
