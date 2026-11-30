import type { LogLevel, Logger } from '@smartsense/types';

type Sink = (level: LogLevel, message: string, context?: Readonly<Record<string, unknown>>) => void;

const consoleSink: Sink = (level, message, context) => {
  const line = `[SmartSense] ${message}`;
  const args = context === undefined ? [line] : [line, context];
  switch (level) {
    case 'debug':
      console.debug(...args);
      break;
    case 'info':
      console.info(...args);
      break;
    case 'warn':
      console.warn(...args);
      break;
    case 'error':
      console.error(...args);
      break;
  }
};

/**
 * Creates a logger. The default sink writes to the console; a crash-reporting
 * service can be plugged in later by passing a different sink.
 */
export function createLogger(sink: Sink = consoleSink): Logger {
  return {
    debug: (message, context) => sink('debug', message, context),
    info: (message, context) => sink('info', message, context),
    warn: (message, context) => sink('warn', message, context),
    error: (message, context) => sink('error', message, context),
  };
}

export const logger = createLogger();
