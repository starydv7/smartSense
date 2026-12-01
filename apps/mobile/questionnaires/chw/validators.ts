import type { ValidatorRegistry } from '@smartsense/questionnaire';

/** Validators referenced by name from the CHW questionnaire definition. */
export const chwValidators: ValidatorRegistry = {
  /** Q16 Year of Birth: valid from 1900 (checked by `min`) through the current year. */
  'not-after-current-year': (value) => {
    const year = new Date().getFullYear();
    return typeof value === 'number' && value > year ? `Enter a year no later than ${year}.` : null;
  },
};
