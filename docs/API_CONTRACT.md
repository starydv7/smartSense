# API contract (existing backend)

Source: `C:\Users\Tav lab\Downloads\surveyRowsController (4).js`, dated 24-10-2025. It is the newest of five copies; `(3)` differs only slightly. Only the controller is available. **Not available:** route definitions (URL paths and HTTP methods), base URL, authentication middleware, the database schema, and the `individual_survey` usage. Nothing below was tested against a running server.

## Verified from the source

| Topic        | Finding                                                                                                                                                                                                                                                                                     |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Handlers     | `submitSurveyData` (one row), `bulkSubmitSurveyData` (`surveys` array, one transaction), `submitIndividualSurvey` (`individual_survey` table), `addFamilyToHousehold`, `addIndividualsToFamily`, `updateSurveyData`, plus read and statistics handlers.                                     |
| `asha_id`    | Always `req.user.id` from the authenticated user. Any `asha_id` in the body is ignored. Requests without `req.user` fail with "User authentication required".                                                                                                                               |
| Record shape | One flat `survey_rows` row per person. Only the listed columns are read from each record; **other fields are silently ignored**. The column list is copied in `apps/mobile/questionnaires/chw/contract.ts`.                                                                                 |
| Idempotency  | `INSERT … ON CONFLICT (id) DO UPDATE`, with `id` taken from the record. A client-generated `id` per record makes resubmission an update, not a duplicate. The outbox relies on this.                                                                                                        |
| Images       | Multipart fields `prescription_image` / `self_medicine_image` (single) or `prescription_images[]` / `self_medicine_images[]` (bulk). Allowed types: `image/jpeg`, `image/jpg`, `image/png`, `image/webp`. Max 5 MB. The single endpoint also reads `prescription_image_data` from the body. |
| Errors       | 400 `{ success: false, message, errors }` for validation; 500 otherwise. No 401 handling in the controller (presumably in middleware).                                                                                                                                                      |
| Q26          | `survey_rows` has no Q26 column. `individual_survey` has `self_medicine_name`, which this app now uses as Q26's key.                                                                                                                                                                        |

## Fields the app sends that `survey_rows` drops

`state_lgd_code`, `district_lgd_code`, `taluk_lgd_code`, `symptoms_other`, `medicine_name_without_prescription` (Q25) and `self_medicine_name` (Q26). The completed-survey screen lists these per record ("Not stored by the current survey_rows API"). The fix is the backend migration in DATABASE_CONTRACT.md.

## Open questions (OQ). These block the transport.

| ID   | Question                                                                                                                                                              |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OQ-1 | URL paths, HTTP methods and base URL for `submitSurveyData` and `bulkSubmitSurveyData`.                                                                               |
| OQ-2 | Type of `survey_rows.id`. A UUID string works with the outbox; a serial integer would need a different idempotency key (e.g. a new unique `client_record_id` column). |
| OQ-3 | Login flow: how the app gets a token, its lifetime, and refresh. Which status code means "expired" (needed for `auth_required`)?                                      |
| OQ-4 | Should photos go as multipart files (bulk) or as base64 in the body (single)? See BE-02 and BE-03.                                                                    |
| OQ-5 | Is `individual_survey` (`submitIndividualSurvey`) still used, and should Q26 also go there?                                                                           |
| OQ-6 | Server-side validation: the controller runs `express-validator` results, but the rules are in the (missing) routes file.                                              |

## Transport to implement once OQ-1 to OQ-4 are answered

Implement `SyncTransport.send(item, signal)` in `apps/mobile/services/sync.ts`:

- `POST` the item's `records` (with their `id`s) and its attachment files to the bulk endpoint, with `Authorization: Bearer <token>` over HTTPS. Pass `signal` to `fetch`.
- Map responses to results:
  - 2xx → `{ ok: true }`
  - 401/403 → `auth`
  - 400/422 → `rejected`
  - 5xx → `server`
  - a network error → `network`
  - an unreadable photo file → `attachment`
- Never put record values in `message`.
