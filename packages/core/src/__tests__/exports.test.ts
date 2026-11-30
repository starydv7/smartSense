import * as core from '../index';

describe('@smartsense/core public API', () => {
  it('exposes exactly the intended runtime exports', () => {
    expect(Object.keys(core).sort()).toEqual(
      [
        'AppError',
        'LOG_LEVELS',
        'REDACTED',
        'assertNever',
        'configField',
        'createConsoleSink',
        'createLogger',
        'err',
        'invariant',
        'isAppError',
        'isDefined',
        'isErr',
        'isNonEmptyString',
        'isOk',
        'isPlainObject',
        'isSensitiveKey',
        'mapResult',
        'ok',
        'parseConfig',
        'redactSensitive',
        'toAppError',
        'tryCatch',
        'tryCatchAsync',
        'unwrapOr',
      ].sort(),
    );
  });
});
