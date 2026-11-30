import type { LogContext, Logger, LogLevel } from '@smartsense/types';

import { redactSensitive } from './redact';

export const LOG_LEVELS = ['debug', 'info', 'warn', 'error'] as const satisfies readonly LogLevel[];

const severity: Readonly<Record<LogLevel, number>> = { debug: 0, info: 1, warn: 2, error: 3 };

export interface LogEntry {
  readonly level: LogLevel;
  readonly message: string;
  /** Already redacted. */
  readonly context?: LogContext;
  readonly timestamp: string;
}

/** Destination for log entries, such as the console. Must not throw. */
export type LogSink = (entry: LogEntry) => void;

export interface ConfigurableLogger extends Logger {
  readonly minLevel: LogLevel;
  setMinLevel(level: LogLevel): void;
}

export interface CreateLoggerOptions {
  readonly sink: LogSink;
  /** Entries below this level are discarded. Defaults to `info`. */
  readonly minLevel?: LogLevel;
  readonly now?: () => Date;
}

/**
 * Creates a level-filtered logger. Context is always passed through
 * {@link redactSensitive} before it reaches the sink; this cannot be disabled.
 */
export function createLogger({
  sink,
  minLevel = 'info',
  now = () => new Date(),
}: CreateLoggerOptions): ConfigurableLogger {
  let threshold = minLevel;

  const write = (level: LogLevel, message: string, context?: LogContext) => {
    if (severity[level] < severity[threshold]) return;
    const base = { level, message, timestamp: now().toISOString() };
    sink(
      context === undefined ? base : { ...base, context: redactSensitive(context) as LogContext },
    );
  };

  return {
    get minLevel() {
      return threshold;
    },
    setMinLevel(level) {
      threshold = level;
    },
    debug: (message, context) => write('debug', message, context),
    info: (message, context) => write('info', message, context),
    warn: (message, context) => write('warn', message, context),
    error: (message, context) => write('error', message, context),
  };
}

/** The subset of the JavaScript console used by {@link createConsoleSink}. */
export type ConsoleLike = Readonly<Record<LogLevel, (...args: unknown[]) => void>>;

/**
 * Sink that writes to the JavaScript console with a fixed prefix. Never sends data elsewhere.
 * Core targets every JavaScript runtime, so the console is read from `globalThis`.
 */
export function createConsoleSink(
  prefix: string,
  target: ConsoleLike = (globalThis as unknown as { console: ConsoleLike }).console,
): LogSink {
  return ({ level, message, context }) => {
    const line = `[${prefix}] ${message}`;
    if (context === undefined) {
      target[level](line);
    } else {
      target[level](line, context);
    }
  };
}
