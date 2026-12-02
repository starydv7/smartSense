import type { JsonValue } from '@smartsense/questionnaire';

/**
 * Columns the existing backend writes to `survey_rows`, copied from
 * `buildSurveyInsertQuery` in `surveyRowsController (4).js` (24-10-2025). The server
 * reads only these fields from each record and ignores everything else. `asha_id` is
 * always taken from the logged-in user on the server, never from the request.
 * Update this list only from the backend source, never by guessing.
 */
export const SURVEY_ROWS_COLUMNS: readonly string[] = [
  'id',
  'asha_id',
  'household_code',
  'family_code',
  'individual_code',
  'individual_full_name',
  'date_of_visit',
  'state',
  'district',
  'taluk',
  'village_town',
  'nearest_health_facility',
  'anyone_sick',
  'members_took_medicine_60d',
  'age',
  'gender',
  'occupation',
  'symptoms',
  'long_term_conditions',
  'advised_short_course',
  'antibiotic_names',
  'antibiotic_source',
  'has_prescription',
  'prescription_image_data',
  'prescription_image_mimetype',
  'prescription_image_size',
  'prescription_image_original_name',
  'self_medicine_image_data',
  'self_medicine_image_mimetype',
  'self_medicine_image_size',
  'self_medicine_image_original_name',
  'completed_course',
  'stop_reason',
  'stop_reason_other',
  'restarted_course',
  'explained_importance',
  'told_dangers',
  'understands_consequence',
  'side_effect_action',
  'side_effect_action_other',
  'wants_health_info',
  'first_place_sought_treatment',
  'first_place_sought_treatment_other',
  'taken_without_doctor',
  'asked_for_strong_medicine',
  'frequency_self_antibiotic_use',
  'decision_factor',
  'unused_medicine_disposal',
  'unused_medicine_disposal_other',
  'info_sources',
  'topics_sought',
  'pharmacy_travel_time',
  'ever_turned_away',
  'reason_turned_away',
  'reason_turned_away_other',
  'barriers',
  'medicine_name',
  'head_of_family',
  'abha_number',
];

export interface ContractCheck {
  /** Fields the current `survey_rows` endpoint stores. */
  readonly accepted: readonly string[];
  /** Fields the app sends that the current endpoint silently drops. */
  readonly dropped: readonly string[];
}

/** Which of a record's fields the current `survey_rows` endpoint would store or drop. */
export function checkSurveyRowsContract(
  record: Readonly<Record<string, JsonValue>>,
): ContractCheck {
  const keys = Object.keys(record);
  return {
    accepted: keys.filter((key) => SURVEY_ROWS_COLUMNS.includes(key)),
    dropped: keys.filter((key) => !SURVEY_ROWS_COLUMNS.includes(key)),
  };
}
