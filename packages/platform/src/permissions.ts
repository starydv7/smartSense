import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';

import { type AppError, ok, tryCatchAsync } from '@smartsense/core';
import type { PermissionKind, PermissionResult, Result } from '@smartsense/types';

import { useAppLifecycle } from './lifecycle';

/**
 * Permission response shape shared by Expo modules (`expo-camera`, `expo-media-library`,
 * `expo-notifications`, `expo-location`). Declared structurally so this package does
 * not depend on any of those native modules.
 */
export interface NativePermissionResponse {
  readonly status: 'granted' | 'denied' | 'undetermined';
  readonly canAskAgain: boolean;
}

/** Bridges a native module's permission functions into the SmartSense abstraction. */
export interface PermissionAdapter {
  check(): Promise<NativePermissionResponse>;
  request(): Promise<NativePermissionResponse>;
}

/** Explanation shown to the user before the system prompt or after a denial. */
export interface PermissionRationale {
  readonly title: string;
  readonly message: string;
}

export interface PermissionDefinition {
  readonly kind: PermissionKind;
  readonly rationale: PermissionRationale;
  /** `null` when the permission does not exist on the current platform. */
  readonly adapter: PermissionAdapter | null;
}

/** Maps a native response to a normalized result. */
export function normalizePermission(
  kind: PermissionKind,
  response: NativePermissionResponse,
): PermissionResult {
  if (response.status === 'granted') {
    return { kind, status: 'granted', canAskAgain: response.canAskAgain };
  }
  if (response.status === 'undetermined') {
    return { kind, status: 'undetermined', canAskAgain: true };
  }
  return {
    kind,
    status: response.canAskAgain ? 'denied' : 'blocked',
    canAskAgain: response.canAskAgain,
  };
}

function unavailable(kind: PermissionKind): PermissionResult {
  return { kind, status: 'unavailable', canAskAgain: false };
}

/** Reads the current status without prompting the user. */
export async function checkPermission(
  definition: PermissionDefinition,
): Promise<Result<PermissionResult, AppError>> {
  const { adapter, kind } = definition;
  if (adapter === null) return ok(unavailable(kind));
  return tryCatchAsync(async () => normalizePermission(kind, await adapter.check()));
}

/**
 * Prompts the user only when the system can still show a prompt. Granted, blocked and
 * unavailable permissions are returned as-is. Call this from a user action for the
 * feature that needs the permission, never during startup.
 */
export async function requestPermission(
  definition: PermissionDefinition,
): Promise<Result<PermissionResult, AppError>> {
  const current = await checkPermission(definition);
  if (
    !current.ok ||
    (current.value.status !== 'undetermined' && current.value.status !== 'denied')
  ) {
    return current;
  }
  const { adapter, kind } = definition;
  if (adapter === null) return ok(unavailable(kind));
  return tryCatchAsync(async () => normalizePermission(kind, await adapter.request()));
}

/** Opens this app's page in the system settings, where blocked permissions can be changed. */
export function openAppSettings(): Promise<void> {
  return Linking.openSettings();
}

export interface UsePermissionResult {
  /** `null` until the first check completes. */
  readonly result: PermissionResult | null;
  readonly error: AppError | null;
  readonly loading: boolean;
  readonly request: () => Promise<Result<PermissionResult, AppError>>;
  readonly refresh: () => Promise<void>;
}

/**
 * Tracks a permission's status. Checks (without prompting) on mount and whenever the
 * app returns to the foreground, because the user may have changed it in settings.
 *
 * Define `definition` at module scope so it keeps the same identity between renders;
 * a new object on every render would re-run the initial check.
 */
export function usePermission(definition: PermissionDefinition): UsePermissionResult {
  const [result, setResult] = useState<PermissionResult | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [loading, setLoading] = useState(true);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const apply = useCallback((outcome: Result<PermissionResult, AppError>) => {
    if (!mounted.current) return;
    if (outcome.ok) {
      setResult(outcome.value);
      setError(null);
    } else {
      setError(outcome.error);
    }
    setLoading(false);
  }, []);

  const refresh = useCallback(async () => {
    apply(await checkPermission(definition));
  }, [apply, definition]);

  const request = useCallback(async () => {
    setLoading(true);
    const outcome = await requestPermission(definition);
    apply(outcome);
    return outcome;
  }, [apply, definition]);

  // Initial check. A cancelled flag drops results that arrive after the definition changes.
  useEffect(() => {
    let cancelled = false;
    void checkPermission(definition).then((outcome) => {
      if (!cancelled) apply(outcome);
    });
    return () => {
      cancelled = true;
    };
  }, [definition, apply]);

  useAppLifecycle({ onForeground: () => void refresh() });

  return { result, error, loading, request, refresh };
}
