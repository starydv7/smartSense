import { useMemo } from 'react';

import { getPlatformInfo } from '@smartsense/platform';
import type { PlatformInfo } from '@smartsense/types';

/** Platform information is static for the app's lifetime, so it is computed once. */
export function usePlatformInfo(): PlatformInfo {
  return useMemo(() => getPlatformInfo(), []);
}
