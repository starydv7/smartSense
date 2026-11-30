import type { AppEnvironment } from '@smartsense/types';

const environments: readonly AppEnvironment[] = ['development', 'preview', 'production'];

/** Parses an environment name, falling back to `development` for unknown values. */
export function parseAppEnvironment(value: string | undefined): AppEnvironment {
  return environments.find((env) => env === value) ?? 'development';
}

/**
 * Public runtime configuration. Values come from `EXPO_PUBLIC_*` variables, which
 * Expo inlines at build time. They must never contain secrets.
 */
export const env = {
  appEnv: parseAppEnvironment(process.env.EXPO_PUBLIC_APP_ENV),
} as const;
