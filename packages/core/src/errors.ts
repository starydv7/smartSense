import type { AppErrorCode, AppErrorShape } from '@smartsense/types';

export interface AppErrorOptions {
  readonly details?: Readonly<Record<string, unknown>>;
  readonly cause?: unknown;
}

/**
 * Base error type for expected, categorized failures.
 * Carries a stable `code` so callers can branch without parsing messages.
 */
export class AppError extends Error implements AppErrorShape {
  readonly code: AppErrorCode;
  readonly details?: Readonly<Record<string, unknown>>;

  constructor(code: AppErrorCode, message: string, options: AppErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'AppError';
    this.code = code;
    if (options.details !== undefined) {
      this.details = options.details;
    }
    Object.setPrototypeOf(this, new.target.prototype);
  }

  /** Returns a plain, serializable representation of this error. */
  toJSON(): AppErrorShape {
    return this.details === undefined
      ? { code: this.code, message: this.message }
      : { code: this.code, message: this.message, details: this.details };
  }
}

export function isAppError(value: unknown): value is AppError {
  return value instanceof AppError;
}

/** Normalizes any thrown value into an `AppError`. */
export function toAppError(value: unknown, fallbackCode: AppErrorCode = 'UNKNOWN'): AppError {
  if (isAppError(value)) {
    return value;
  }
  if (value instanceof Error) {
    return new AppError(fallbackCode, value.message, { cause: value });
  }
  if (typeof value === 'string' && value.length > 0) {
    return new AppError(fallbackCode, value);
  }
  return new AppError(fallbackCode, 'An unknown error occurred.', { cause: value });
}
