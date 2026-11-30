import { AppState, type AppStateStatus } from 'react-native';

type Listener = (state: AppStateStatus) => void;

/**
 * Replaces React Native's AppState with a controllable fake for tests.
 * Call in `beforeEach` and call `restore()` in `afterEach`.
 */
export function installFakeAppState(initial: AppStateStatus = 'active') {
  const listeners = new Set<Listener>();
  let current: AppStateStatus = initial;
  const original = Object.getOwnPropertyDescriptor(AppState, 'currentState');
  Object.defineProperty(AppState, 'currentState', { configurable: true, get: () => current });

  const addEventListener = jest
    .spyOn(AppState, 'addEventListener')
    .mockImplementation((_type, listener) => {
      listeners.add(listener as Listener);
      return { remove: () => listeners.delete(listener as Listener) } as ReturnType<
        typeof AppState.addEventListener
      >;
    });

  return {
    listeners,
    addEventListener,
    /** Sets the current state without notifying listeners. */
    setCurrent(state: AppStateStatus) {
      current = state;
    },
    /** Sets the current state and notifies listeners, like a native transition. */
    emit(state: AppStateStatus) {
      current = state;
      listeners.forEach((listener) => listener(state));
    },
    restore() {
      addEventListener.mockRestore();
      if (original) Object.defineProperty(AppState, 'currentState', original);
    },
  };
}
