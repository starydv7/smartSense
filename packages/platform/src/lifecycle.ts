import { useEffect, useEffectEvent, useSyncExternalStore } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import type { AppLifecycleState } from '@smartsense/types';

const knownStates: ReadonlySet<string> = new Set<AppLifecycleState>([
  'active',
  'background',
  'inactive',
  'unknown',
  'extension',
]);

function normalize(state: AppStateStatus | string | null | undefined): AppLifecycleState {
  return typeof state === 'string' && knownStates.has(state)
    ? (state as AppLifecycleState)
    : 'unknown';
}

/** Returns the current application state. */
export function getAppLifecycleState(): AppLifecycleState {
  return normalize(AppState.currentState);
}

/** Subscribes to application state changes. Returns a function that removes the listener. */
export function subscribeToAppState(listener: (state: AppLifecycleState) => void): () => void {
  const subscription = AppState.addEventListener('change', (next) => listener(normalize(next)));
  return () => subscription.remove();
}

/** Current application state, re-rendering when it changes. */
export function useAppLifecycleState(): AppLifecycleState {
  return useSyncExternalStore(subscribeToAppState, getAppLifecycleState, getAppLifecycleState);
}

export interface AppLifecycleHandlers {
  /** The app returned to the foreground (`inactive` or `background` -> `active`). */
  readonly onForeground?: () => void;
  /** The app moved to the background. */
  readonly onBackground?: () => void;
  /** Any state change. */
  readonly onChange?: (next: AppLifecycleState, previous: AppLifecycleState) => void;
}

/**
 * Runs handlers on application state transitions. Holds a single subscription for
 * the component's lifetime; handlers may change between renders without resubscribing.
 */
export function useAppLifecycle({
  onChange,
  onForeground,
  onBackground,
}: AppLifecycleHandlers): void {
  // Effect events always see the latest handlers without re-running the subscription effect.
  const handleTransition = useEffectEvent(
    (next: AppLifecycleState, previous: AppLifecycleState) => {
      onChange?.(next, previous);
      if (next === 'active' && (previous === 'background' || previous === 'inactive')) {
        onForeground?.();
      } else if (next === 'background') {
        onBackground?.();
      }
    },
  );

  useEffect(() => {
    let previous = getAppLifecycleState();
    return subscribeToAppState((next) => {
      if (next === previous) return;
      handleTransition(next, previous);
      previous = next;
    });
  }, []);
}
