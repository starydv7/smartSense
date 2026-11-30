import {
  type AppError,
  configField,
  type ConfigSource,
  LOG_LEVELS,
  mapResult,
  parseConfig,
} from '@smartsense/core';
import type { AppEnvironment, BaseAppConfig, Result } from '@smartsense/types';

export const APP_ENVIRONMENTS = [
  'development',
  'preview',
  'production',
] as const satisfies readonly AppEnvironment[];

/**
 * Public configuration schema. Only `EXPO_PUBLIC_*` variables may appear here: Expo
 * inlines them into the JavaScript bundle, so they are visible to anyone with the app.
 * Never add secrets. Private values belong on a server, not in the app.
 */
const schema = {
  appEnv: configField.oneOf('EXPO_PUBLIC_APP_ENV', APP_ENVIRONMENTS, {
    defaultValue: 'development',
  }),
  logLevel: configField.oneOf('EXPO_PUBLIC_LOG_LEVEL', LOG_LEVELS),
};

export type AppConfig = BaseAppConfig;

/**
 * Reads public environment variables. Each variable must be referenced statically as
 * `process.env.EXPO_PUBLIC_NAME`; Expo cannot inline dynamic lookups such as `process.env[key]`.
 */
export function readPublicEnv(): ConfigSource {
  return {
    EXPO_PUBLIC_APP_ENV: process.env.EXPO_PUBLIC_APP_ENV,
    EXPO_PUBLIC_LOG_LEVEL: process.env.EXPO_PUBLIC_LOG_LEVEL,
  };
}

/**
 * Validates configuration. When no log level is set, production builds log warnings and
 * errors only, and other environments log everything.
 */
export function loadAppConfig(source: ConfigSource = readPublicEnv()): Result<AppConfig, AppError> {
  return mapResult(parseConfig(schema, source), (values) =>
    Object.freeze({
      appEnv: values.appEnv,
      logLevel: values.logLevel ?? (values.appEnv === 'production' ? 'warn' : 'debug'),
    }),
  );
}
