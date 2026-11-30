import { configField, parseConfig } from '../config';
import { AppError } from '../errors';

const environments = ['development', 'preview', 'production'] as const;

const schema = {
  appEnv: configField.oneOf('APP_ENV', environments, { defaultValue: 'development' }),
  region: configField.oneOf('REGION', ['eu', 'us'], { required: true }),
  label: configField.string('LABEL'),
  name: configField.string('NAME', { defaultValue: 'SmartSense' }),
};

describe('parseConfig', () => {
  it('parses valid values and applies defaults', () => {
    const result = parseConfig(schema, { REGION: 'eu', LABEL: '  beta  ' });
    expect(result).toEqual({
      ok: true,
      value: { appEnv: 'development', region: 'eu', label: 'beta', name: 'SmartSense' },
    });
    if (result.ok) {
      expect(Object.isFrozen(result.value)).toBe(true);
    }
  });

  it('leaves optional values without a default undefined', () => {
    const result = parseConfig(schema, { REGION: 'us' });
    expect(result.ok && result.value.label).toBeUndefined();
  });

  it('treats empty strings as missing', () => {
    const result = parseConfig(schema, { REGION: '   ', APP_ENV: '' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.details).toEqual({
        issues: [
          { key: 'region', env: 'REGION', problem: 'missing', message: 'REGION is required' },
        ],
      });
    }
  });

  it('collects every problem into one CONFIGURATION error without leaking raw values', () => {
    const result = parseConfig(schema, { APP_ENV: 'staging-secret-value' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBeInstanceOf(AppError);
      expect(result.error.code).toBe('CONFIGURATION');
      expect(result.error.message).toBe(
        'Invalid configuration: APP_ENV must be one of: development, preview, production; REGION is required.',
      );
      expect(JSON.stringify(result.error.toJSON())).not.toContain('staging-secret-value');
    }
  });
});
