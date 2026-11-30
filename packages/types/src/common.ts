/** A value that may be `null`. */
export type Nullable<T> = T | null;

/** A value that may be `null` or `undefined`. */
export type Maybe<T> = T | null | undefined;

/** Makes the listed keys of `T` required. */
export type RequireKeys<T, K extends keyof T> = Omit<T, K> & Required<Pick<T, K>>;

/** Recursively marks every property of `T` as `readonly`. */
export type DeepReadonly<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends object
    ? { readonly [P in keyof T]: DeepReadonly<T[P]> }
    : T;

/** Deployment environment the application is running in. */
export type AppEnvironment = 'development' | 'preview' | 'production';
