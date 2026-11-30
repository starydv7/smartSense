import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';

import type { ConnectionType, ConnectivityState } from '@smartsense/types';

/** State reported before the first native reading arrives. */
export const UNKNOWN_CONNECTIVITY: ConnectivityState = Object.freeze({
  status: 'unknown',
  type: 'unknown',
  isConnected: null,
  isInternetReachable: null,
});

const connectionTypes: ReadonlySet<string> = new Set<ConnectionType>([
  'wifi',
  'cellular',
  'ethernet',
  'bluetooth',
  'vpn',
  'wimax',
  'other',
  'none',
  'unknown',
]);

/** Converts a NetInfo reading into the SmartSense connectivity contract. */
export function toConnectivityState(state: NetInfoState): ConnectivityState {
  const type = connectionTypes.has(state.type) ? (state.type as ConnectionType) : 'other';
  return {
    status: state.isConnected === null ? 'unknown' : state.isConnected ? 'online' : 'offline',
    type,
    isConnected: state.isConnected,
    isInternetReachable: state.isInternetReachable,
  };
}

let configured = false;

/**
 * NetInfo pings a third-party URL from JavaScript when the OS does not report
 * reachability itself. SmartSense does not contact external endpoints, so that probe is
 * disabled and `isInternetReachable` reflects only what the operating system reports.
 * `NetInfo.configure` resets existing listeners, so it runs once, before the first use.
 */
function ensureConfigured(): void {
  if (configured) return;
  NetInfo.configure({ reachabilityShouldRun: () => false });
  configured = true;
}

/** Reads the current connectivity state once. */
export async function fetchConnectivity(): Promise<ConnectivityState> {
  ensureConfigured();
  return toConnectivityState(await NetInfo.fetch());
}

/**
 * Subscribes to connectivity changes. The listener also receives the current state
 * shortly after subscribing. Returns a function that removes the listener.
 *
 * NetInfo shares a single native subscription across all listeners, so calling this
 * from several places does not add native observers. Apps should still prefer one
 * subscription that feeds app state.
 */
export function subscribeToConnectivity(listener: (state: ConnectivityState) => void): () => void {
  ensureConfigured();
  return NetInfo.addEventListener((state) => listener(toConnectivityState(state)));
}
