import { AppError, err, ok } from '@smartsense/core';
import type { PlatformCapabilities, Result } from '@smartsense/types';

import { getPlatformCapabilities, getPlatformInfo } from './platformInfo';

export type CapabilityName = keyof PlatformCapabilities;

/** True when the named capability is available on the current platform. */
export function hasCapability(name: CapabilityName): boolean {
  return getPlatformCapabilities()[name];
}

/**
 * Checks a capability and returns an `UNSUPPORTED` error result when it is missing,
 * so features can degrade gracefully instead of crashing.
 */
export function requireCapability(name: CapabilityName): Result<true, AppError> {
  if (hasCapability(name)) {
    return ok(true);
  }
  const { os } = getPlatformInfo();
  return err(
    new AppError('UNSUPPORTED', `Capability "${name}" is not available on ${os}.`, {
      details: { capability: name, os },
    }),
  );
}
