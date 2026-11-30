import { assertNever, invariant } from '../assert';
import { AppError, isAppError, toAppError } from '../errors';
import { isDefined, isNonEmptyString, isPlainObject } from '../guards';

describe('AppError', () => {
  it('keeps code, message and details', () => {
    const error = new AppError('NOT_FOUND', 'Missing', { details: { id: 1 } });
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('AppError');
    expect(error.toJSON()).toEqual({ code: 'NOT_FOUND', message: 'Missing', details: { id: 1 } });
  });

  it('omits details from JSON when absent', () => {
    expect(new AppError('TIMEOUT', 'Slow').toJSON()).toEqual({ code: 'TIMEOUT', message: 'Slow' });
  });

  it('normalizes unknown values', () => {
    const original = new AppError('VALIDATION', 'bad');
    expect(toAppError(original)).toBe(original);
    expect(toAppError(new Error('plain')).message).toBe('plain');
    expect(toAppError('text', 'UNSUPPORTED').code).toBe('UNSUPPORTED');
    expect(toAppError(undefined).message).toBe('An unknown error occurred.');
    expect(isAppError(toAppError(123))).toBe(true);
    expect(isAppError(new Error('x'))).toBe(false);
  });
});

describe('assertions', () => {
  it('invariant throws only on falsy conditions', () => {
    expect(() => invariant(true, 'never')).not.toThrow();
    expect(() => invariant(0, 'zero')).toThrow(AppError);
  });

  it('assertNever always throws', () => {
    expect(() => assertNever('x' as never)).toThrow('Unexpected value: x');
  });
});

describe('guards', () => {
  it('isDefined', () => {
    expect(isDefined(0)).toBe(true);
    expect(isDefined(null)).toBe(false);
    expect(isDefined(undefined)).toBe(false);
  });

  it('isNonEmptyString', () => {
    expect(isNonEmptyString('a')).toBe(true);
    expect(isNonEmptyString('   ')).toBe(false);
    expect(isNonEmptyString(1)).toBe(false);
  });

  it('isPlainObject', () => {
    expect(isPlainObject({})).toBe(true);
    expect(isPlainObject(Object.create(null))).toBe(true);
    expect(isPlainObject([])).toBe(false);
    expect(isPlainObject(new Date())).toBe(false);
    expect(isPlainObject(null)).toBe(false);
  });
});
