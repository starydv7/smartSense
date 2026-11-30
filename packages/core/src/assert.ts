import { AppError } from './errors';

/** Throws an `INVARIANT` error when `condition` is falsy. */
export function invariant(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new AppError('INVARIANT', message);
  }
}

/** Compile-time exhaustiveness check for discriminated unions. */
export function assertNever(value: never, message = 'Unexpected value'): never {
  throw new AppError('INVARIANT', `${message}: ${String(value)}`);
}
