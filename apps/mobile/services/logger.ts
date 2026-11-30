import { createConsoleSink, createLogger } from '@smartsense/core';

/**
 * Application logger. Writes to the device console only; context is always redacted.
 * Starts verbose in development and quiet in release builds; `initializeApp` then
 * applies the configured level.
 */
export const logger = createLogger({
  sink: createConsoleSink('SmartSense'),
  minLevel: __DEV__ ? 'debug' : 'warn',
});
