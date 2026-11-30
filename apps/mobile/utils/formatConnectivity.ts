import type { ConnectionType, ConnectivityState } from '@smartsense/types';

const connectionNames: Readonly<Record<ConnectionType, string>> = {
  wifi: 'Wi-Fi',
  cellular: 'Cellular',
  ethernet: 'Ethernet',
  bluetooth: 'Bluetooth',
  vpn: 'VPN',
  wimax: 'WiMAX',
  other: 'Other network',
  none: 'No network',
  unknown: 'Unknown',
};

/** Short status label, e.g. "Online · Wi-Fi", "Offline" or "Checking…". */
export function formatConnectivity(state: ConnectivityState): string {
  switch (state.status) {
    case 'unknown':
      return 'Checking…';
    case 'offline':
      return 'Offline';
    case 'online':
      return `Online · ${connectionNames[state.type]}`;
  }
}

/** Internet reachability as reported by the OS. Being online does not imply reachability. */
export function formatReachability(state: ConnectivityState): string {
  if (state.isInternetReachable === null) return 'Not determined';
  return state.isInternetReachable ? 'Reachable' : 'Not reachable';
}
