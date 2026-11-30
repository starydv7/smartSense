import type { NetInfoState } from '@react-native-community/netinfo';

import mockNetInfo, { emit, listeners } from '../../testing/fakeNetInfo';
import {
  fetchConnectivity,
  subscribeToConnectivity,
  toConnectivityState,
  UNKNOWN_CONNECTIVITY,
} from '../connectivity';

jest.mock('@react-native-community/netinfo', () => jest.requireActual('../../testing/fakeNetInfo'));

interface Reading {
  readonly type?: string;
  readonly isConnected?: boolean | null;
  readonly isInternetReachable?: boolean | null;
}

function reading(partial: Reading): NetInfoState {
  return {
    type: 'wifi',
    isConnected: true,
    isInternetReachable: true,
    details: null,
    ...partial,
  } as NetInfoState;
}

describe('toConnectivityState', () => {
  it('maps connected, disconnected and unknown readings', () => {
    expect(toConnectivityState(reading({}))).toEqual({
      status: 'online',
      type: 'wifi',
      isConnected: true,
      isInternetReachable: true,
    });
    expect(
      toConnectivityState(
        reading({ type: 'none', isConnected: false, isInternetReachable: false }),
      ),
    ).toMatchObject({ status: 'offline', type: 'none' });
    expect(
      toConnectivityState(
        reading({ type: 'unknown', isConnected: null, isInternetReachable: null }),
      ),
    ).toEqual(UNKNOWN_CONNECTIVITY);
  });

  it('keeps network attachment separate from internet reachability', () => {
    expect(toConnectivityState(reading({ isInternetReachable: false }))).toMatchObject({
      status: 'online',
      isInternetReachable: false,
    });
  });
});

describe('connectivity subscriptions', () => {
  beforeEach(() => listeners.clear());

  it('disables the third-party reachability probe exactly once', async () => {
    mockNetInfo.fetch.mockResolvedValue(reading({ type: 'cellular' }));
    await expect(fetchConnectivity()).resolves.toMatchObject({
      status: 'online',
      type: 'cellular',
    });
    subscribeToConnectivity(() => undefined)();
    expect(mockNetInfo.configure).toHaveBeenCalledTimes(1);
    const config = mockNetInfo.configure.mock.calls[0]?.[0] as {
      reachabilityShouldRun: () => boolean;
    };
    expect(config.reachabilityShouldRun()).toBe(false);
  });

  it('delivers normalized changes and stops after unsubscribe', () => {
    const received: string[] = [];
    const unsubscribe = subscribeToConnectivity((state) => received.push(state.status));
    emit(reading({}));
    emit(reading({ isConnected: false }));
    unsubscribe();
    expect(listeners.size).toBe(0);
    emit(reading({}));
    expect(received).toEqual(['online', 'offline']);
  });
});
