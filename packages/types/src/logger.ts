export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

/** Structured data attached to a log entry. Sensitive keys are redacted by the logger. */
export type LogContext = Readonly<Record<string, unknown>>;

/** Minimal logging contract so packages never depend on a concrete logger. */
export interface Logger {
  debug(message: string, context?: LogContext): void;
  info(message: string, context?: LogContext): void;
  warn(message: string, context?: LogContext): void;
  error(message: string, context?: LogContext): void;
}
