/** Successful outcome of an operation. */
export interface Ok<T> {
  readonly ok: true;
  readonly value: T;
}

/** Failed outcome of an operation. */
export interface Err<E> {
  readonly ok: false;
  readonly error: E;
}

/**
 * Explicit success/failure contract for operations that can fail in expected ways.
 * Runtime helpers live in `@smartsense/core`.
 */
export type Result<T, E = AppErrorShape> = Ok<T> | Err<E>;

/** Stable, machine-readable error categories shared across packages. */
export type AppErrorCode =
  | 'UNKNOWN'
  | 'VALIDATION'
  | 'NOT_FOUND'
  | 'UNSUPPORTED'
  | 'PERMISSION_DENIED'
  | 'TIMEOUT'
  | 'INVARIANT'
  | 'CONFIGURATION'
  | 'DATABASE';

/** Serializable description of an application error. */
export interface AppErrorShape {
  readonly code: AppErrorCode;
  readonly message: string;
  readonly details?: Readonly<Record<string, unknown>>;
}
