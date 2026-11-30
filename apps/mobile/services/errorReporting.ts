import { toAppError } from '@smartsense/core';
import type { LogContext, Logger } from '@smartsense/types';

import { logger as appLogger } from './logger';

/**
 * Central entry point for unexpected errors. Normalizes the error, logs it with
 * redacted context, and never throws. Logs stay on the device; nothing is sent to
 * an external service.
 */
export function reportError(
  error: unknown,
  context: LogContext = {},
  logger: Logger = appLogger,
): void {
  const appError = toAppError(error);
  logger.error(appError.message, {
    code: appError.code,
    ...(appError.details === undefined ? {} : { details: appError.details }),
    ...context,
  });
}

/**
 * Logs uncaught JavaScript errors before React Native's default handling (the red
 * box in development, a crash in production) runs. Returns a function that restores
 * the previous handler.
 */
export function installGlobalErrorHandler(logger: Logger = appLogger): () => void {
  if (typeof ErrorUtils === 'undefined') return () => undefined;
  const previous = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error: unknown, isFatal?: boolean) => {
    reportError(error, { source: 'global', fatal: isFatal === true }, logger);
    previous(error, isFatal);
  });
  return () => ErrorUtils.setGlobalHandler(previous);
}
