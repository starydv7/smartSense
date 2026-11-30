import { useEffect } from 'react';

import { subscribeToConnectivity } from '@smartsense/platform';

import { useAppStore } from '@/state/appStore';

/**
 * Keeps `connectivity` in the app store current. Mount once, in `AppProviders`;
 * components read the store rather than subscribing themselves.
 */
export function useConnectivitySync(): void {
  const setConnectivity = useAppStore((state) => state.setConnectivity);
  useEffect(() => subscribeToConnectivity(setConnectivity), [setConnectivity]);
}
