import { AppError } from '../errors';
import { err, isErr, isOk, mapResult, ok, tryCatch, tryCatchAsync, unwrapOr } from '../result';

describe('result helpers', () => {
  it('creates ok and err results', () => {
    expect(ok(1)).toEqual({ ok: true, value: 1 });
    expect(err('boom')).toEqual({ ok: false, error: 'boom' });
  });

  it('narrows with isOk and isErr', () => {
    const success = ok('value');
    const failure = err(new AppError('VALIDATION', 'invalid'));
    expect(isOk(success)).toBe(true);
    expect(isErr(success)).toBe(false);
    expect(isOk(failure)).toBe(false);
    expect(isErr(failure)).toBe(true);
  });

  it('unwraps with a fallback', () => {
    expect(unwrapOr(ok(5), 0)).toBe(5);
    expect(unwrapOr(err('x'), 0)).toBe(0);
  });

  it('maps only success values', () => {
    expect(mapResult(ok(2), (n) => n * 10)).toEqual(ok(20));
    const failure = err('nope');
    expect(mapResult(failure, (n: number) => n * 10)).toBe(failure);
  });

  it('captures thrown errors with tryCatch', () => {
    const result = tryCatch(() => {
      throw new Error('kaboom');
    });
    expect(isErr(result)).toBe(true);
    if (!result.ok) {
      expect(result.error).toBeInstanceOf(AppError);
      expect(result.error.message).toBe('kaboom');
      expect(result.error.code).toBe('UNKNOWN');
    }
    expect(tryCatch(() => 42)).toEqual(ok(42));
  });

  it('captures rejected promises with tryCatchAsync', async () => {
    await expect(tryCatchAsync(async () => 'done')).resolves.toEqual(ok('done'));
    const result = await tryCatchAsync(() => Promise.reject(new Error('later')));
    expect(result.ok).toBe(false);
  });
});
