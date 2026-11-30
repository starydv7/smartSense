import * as core from '@smartsense/core';
import * as platform from '@smartsense/platform';
import type { Result } from '@smartsense/types';
import * as ui from '@smartsense/ui';

export interface WorkspaceCheck {
  /** Runtime packages whose exports loaded correctly. */
  readonly loaded: readonly string[];
  /** Runtime packages that failed to load. */
  readonly missing: readonly string[];
}

/**
 * Confirms each runtime workspace package resolved and exposes its entry points.
 * `@smartsense/types` is type-only; it is verified at compile time by the
 * `Result` import above.
 */
export function runWorkspaceCheck(): Result<WorkspaceCheck, core.AppError> {
  return core.tryCatch(() => {
    const checks: readonly (readonly [string, boolean])[] = [
      ['@smartsense/core', typeof core.ok === 'function'],
      ['@smartsense/platform', typeof platform.getPlatformInfo === 'function'],
      ['@smartsense/ui', typeof ui.Button === 'function' && typeof ui.Screen === 'function'],
    ];
    const loaded = checks.filter(([, ok]) => ok).map(([name]) => name);
    const missing = checks.filter(([, ok]) => !ok).map(([name]) => name);
    core.invariant(missing.length === 0, `Packages failed to load: ${missing.join(', ')}`);
    return { loaded, missing };
  });
}
