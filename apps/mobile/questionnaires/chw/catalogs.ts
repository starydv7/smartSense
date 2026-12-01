import type { ChoiceOption, OptionCatalogs } from '@smartsense/questionnaire';

/**
 * Master lists used by the CHW questionnaire. Each entry needs `value` (English, saved),
 * `label` (English) and `labelKn` (Kannada); geography entries also need `code` (LGD code)
 * and, for districts and taluks, `parent` (the parent's English name).
 *
 * None of these lists were supplied, and they were not found in the repository, so
 * they are empty: Q5, Q6, Q7, Q9, Q15 and Q24 show "option list not available" and
 * cannot be completed until the official lists are added here. Do not fill them with
 * guessed values.
 */
export const chwCatalogs: OptionCatalogs = {
  /** Q5: states with LGD codes. */
  states: [] satisfies ChoiceOption[],
  /** Q6: districts with LGD codes; `parent` = state. */
  districts: [] satisfies ChoiceOption[],
  /** Q7: taluks/blocks with LGD codes; `parent` = district. */
  taluks: [] satisfies ChoiceOption[],
  /** Q9: PHC/UPHC list. */
  health_facilities: [] satisfies ChoiceOption[],
  /** Q15: occupation master list (English and Kannada). */
  occupations: [] satisfies ChoiceOption[],
  /** Q24: the 180 antibiotics from `antibiotic_options_master` / `antibiotic_options_kn`. */
  antibiotics: [] satisfies ChoiceOption[],
};

/** Catalog names that are still empty, for showing a clear notice in the app. */
export const missingCatalogs = Object.entries(chwCatalogs)
  .filter(([, entries]) => entries.length === 0)
  .map(([name]) => name);
