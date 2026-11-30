import * as core from '../index';

describe('@smartsense/core public API', () => {
  it('exposes exactly the intended runtime exports', () => {
    expect(Object.keys(core).sort()).toEqual(
      [
        'AppError',
        'assertNever',
        'err',
        'invariant',
        'isAppError',
        'isDefined',
        'isErr',
        'isNonEmptyString',
        'isOk',
        'isPlainObject',
        'mapResult',
        'ok',
        'toAppError',
        'tryCatch',
        'tryCatchAsync',
        'unwrapOr',
      ].sort(),
    );
  });
});
