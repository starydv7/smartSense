import type { Result } from '@smartsense/types';

import { AppError } from './errors';
import { isNonEmptyString } from './guards';
import { err, ok } from './result';

/**
 * Describes one configuration value read from an environment variable.
 * `Out` is the resolved type; it includes `undefined` for optional fields without a default.
 */
export interface ConfigField<Out> {
  /** Environment variable name, used in error messages. */
  readonly env: string;
  readonly required: boolean;
  readonly defaultValue: Exclude<Out, undefined> | undefined;
  /** Returns the parsed value, or a human-readable reason it is invalid. */
  parse(raw: string): Result<Exclude<Out, undefined>, string>;
}

export type ConfigSchema = Readonly<Record<string, ConfigField<unknown>>>;

export type ConfigValues<S extends ConfigSchema> = {
  readonly [K in keyof S]: S[K] extends ConfigField<infer Out> ? Out : never;
};

/** A single validation problem. Never contains the raw value, which may be sensitive. */
export interface ConfigIssue {
  readonly key: string;
  readonly env: string;
  readonly problem: 'missing' | 'invalid';
  readonly message: string;
}

/** Raw environment values keyed by variable name. Empty strings count as missing. */
export type ConfigSource = Readonly<Record<string, string | undefined>>;

interface RequiredOption {
  readonly required: true;
}
interface DefaultOption<T> {
  readonly defaultValue: T;
}
interface OptionalOption {
  readonly required?: false;
}

function field<T>(
  env: string,
  parse: (raw: string) => Result<T, string>,
  options: Partial<RequiredOption & DefaultOption<T>> | OptionalOption,
): ConfigField<T> {
  return {
    env,
    required: 'required' in options && options.required === true,
    defaultValue:
      'defaultValue' in options ? (options.defaultValue as Exclude<T, undefined>) : undefined,
    parse: parse as ConfigField<T>['parse'],
  };
}

function string(env: string, options: RequiredOption): ConfigField<string>;
function string(env: string, options: DefaultOption<string>): ConfigField<string>;
function string(env: string, options?: OptionalOption): ConfigField<string | undefined>;
function string(
  env: string,
  options: RequiredOption | DefaultOption<string> | OptionalOption = {},
): ConfigField<string | undefined> {
  return field<string>(env, (raw) => ok(raw.trim()), options);
}

function oneOf<const V extends readonly [string, ...string[]]>(
  env: string,
  values: V,
  options: RequiredOption,
): ConfigField<V[number]>;
function oneOf<const V extends readonly [string, ...string[]]>(
  env: string,
  values: V,
  options: DefaultOption<V[number]>,
): ConfigField<V[number]>;
function oneOf<const V extends readonly [string, ...string[]]>(
  env: string,
  values: V,
  options?: OptionalOption,
): ConfigField<V[number] | undefined>;
function oneOf<const V extends readonly [string, ...string[]]>(
  env: string,
  values: V,
  options: RequiredOption | DefaultOption<V[number]> | OptionalOption = {},
): ConfigField<V[number] | undefined> {
  return field<V[number]>(
    env,
    (raw) => {
      const value = values.find((candidate) => candidate === raw.trim());
      return value === undefined ? err(`must be one of: ${values.join(', ')}`) : ok(value);
    },
    options,
  );
}

/** Field builders for {@link parseConfig} schemas. */
export const configField = { string, oneOf } as const;

/**
 * Validates `source` against `schema` and returns a typed, frozen configuration.
 * All problems are collected into a single `CONFIGURATION` error so they can be
 * fixed in one pass. Raw values are never included in errors.
 */
export function parseConfig<S extends ConfigSchema>(
  schema: S,
  source: ConfigSource,
): Result<ConfigValues<S>, AppError> {
  const values: Record<string, unknown> = {};
  const issues: ConfigIssue[] = [];

  for (const [key, spec] of Object.entries(schema)) {
    const raw = source[spec.env];
    if (!isNonEmptyString(raw)) {
      if (spec.required) {
        issues.push({ key, env: spec.env, problem: 'missing', message: `${spec.env} is required` });
      } else {
        values[key] = spec.defaultValue;
      }
      continue;
    }
    const parsed = spec.parse(raw);
    if (parsed.ok) {
      values[key] = parsed.value;
    } else {
      issues.push({
        key,
        env: spec.env,
        problem: 'invalid',
        message: `${spec.env} ${parsed.error}`,
      });
    }
  }

  if (issues.length > 0) {
    return err(
      new AppError(
        'CONFIGURATION',
        `Invalid configuration: ${issues.map((issue) => issue.message).join('; ')}.`,
        { details: { issues } },
      ),
    );
  }
  return ok(Object.freeze(values) as ConfigValues<S>);
}
