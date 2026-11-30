import type { NetInfoState } from '@react-native-community/netinfo';

type Listener = (state: NetInfoState) => void;

/** Listeners currently registered with the fake. */
export const listeners = new Set<Listener>();

/** Delivers a reading to every registered listener, like a native change event. */
export function emit(state: NetInfoState): void {
  listeners.forEach((listener) => listener(state));
}

/**
 * Controllable stand-in for `@react-native-community/netinfo`. Use with
 * `jest.mock('@react-native-community/netinfo', () => require('<path>/fakeNetInfo'))`.
 */
const NetInfo = {
  configure: jest.fn(),
  fetch: jest.fn<Promise<NetInfoState>, []>(),
  addEventListener: jest.fn((listener: Listener) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }),
};

export default NetInfo;
