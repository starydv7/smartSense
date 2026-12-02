# Database contract

## Local SQLite (`smartsense.db`)

Migrations are listed in `apps/mobile/services/database.ts`. They are append-only: never edit a migration that has shipped. Foreign keys are on, with WAL journaling. The file is in app-private storage and **not encrypted**.

| Version | Migration                      | Tables                                                 |
| ------- | ------------------------------ | ------------------------------------------------------ |
| 1       | `questionnaireMigration`       | `questionnaire_definitions`, `questionnaire_responses` |
| 2       | `conversationSessionMigration` | `conversation_sessions`                                |
| 3       | `syncOutboxMigration`          | `sync_outbox`                                          |

### `questionnaire_responses` (one row per household survey)

| Column                                                 | Meaning                                                                                                                    |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `id`                                                   | UUID (expo-crypto)                                                                                                         |
| `questionnaire_id`, `questionnaire_version`            | `chw-amr-survey`, 2. Never changes after creation.                                                                         |
| `status`                                               | `draft` or `completed`                                                                                                     |
| `answers` (JSON)                                       | `{ shared: {Q1…Q11}, instances: [{ id: <individual_code>, answers: {Q12…Q46} }] }`. Household answers are stored **once**. |
| `inactive_answers` (JSON)                              | Completed responses only: answers to questions that did not apply. Kept, never submitted.                                  |
| `position`, `created_at`, `updated_at`, `completed_at` |                                                                                                                            |

### `conversation_sessions` (1:1 with a draft; deleted with it)

`response_id` (PK, FK, `ON DELETE CASCADE`), `state` (JSON `SavedConversation`), `updated_at`.

`SavedConversation = { format: 1, cursor, history, skipped, partial, fallback, attempts, paused }`. It never contains an unconfirmed answer. `saveDraft` writes the answers and this row in **one transaction**.

### `sync_outbox` (one row per completed response)

| Column                                                   | Meaning                                                                                             |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `id`                                                     | Idempotency key of the submission (UUID)                                                            |
| `response_id`                                            | UNIQUE, FK `ON DELETE RESTRICT`: a queued survey cannot be deleted                                  |
| `records` (JSON)                                         | Flat records as sent. Each has a stable `id` (record id) and its `individual_code`.                 |
| `attachments` (JSON)                                     | `{ recordIndex, field, mimeTypeField, questionId, uri, mimeType }`. Images stay files on the phone. |
| `status`                                                 | `pending`, `sending`, `synced`, `failed`, `auth_required` or `rejected`                             |
| `attempts`, `last_error`, `next_attempt_at`, `synced_at` |                                                                                                     |

Rows are never deleted by syncing.

## Payload mapping (`buildPayload` → `toRecords` → `buildSubmission`)

| Type                            | Submitted as                                              | Example                                |
| ------------------------------- | --------------------------------------------------------- | -------------------------------------- |
| yes/no                          | boolean                                                   | `anyone_sick: false`                   |
| number                          | integer (English digits)                                  | `age: 25` from "ಇಪ್ಪತ್ತೈದು"              |
| text / ID                       | string; Kannada digits and letter names become English    | `household_code: "A102"` from "ಎ ೧೦೨"  |
| date                            | `YYYY-MM-DD` string                                       | `date_of_visit: "2026-01-15"`          |
| single choice                   | English option value, plus `codeKey` when defined         | `state: "Karnataka"`, `state_lgd_code` |
| multi choice                    | array of English values; `[]` when unanswered             | `symptoms: ["Headache"]`               |
| photo                           | Attachment entry; the record field is `null` until upload | `prescription_image_data`              |
| Not applicable                  | `inapplicableValue` where defined, else omitted           | Q11 `0`, Q24 `[]`, Q45 `"N/A"`         |
| Applicable, unanswered optional | `null` (`[]` for multi)                                   | Q18 `[]`                               |

- Each record = household fields + `individual_code` + that person's fields. Household fields are copied into each record **only at submission**, because `survey_rows` is one flat row per person.
- With no people (Q10 = No), there is one household-only record.
- Every record gets `id` from the outbox.
- `asha_id` is not added by the app: the server sets it from the login (API_CONTRACT.md).

Q23 → `medicine_name` and Q26 → `self_medicine_name` are separate fields (QA-Q26-01).

## Proposed backend migration (not applied: no backend access)

So that `survey_rows` stops dropping fields the app sends (BE-01):

```sql
ALTER TABLE survey_rows
  ADD COLUMN IF NOT EXISTS self_medicine_name TEXT,
  ADD COLUMN IF NOT EXISTS medicine_name_without_prescription BOOLEAN,
  ADD COLUMN IF NOT EXISTS symptoms_other TEXT,
  ADD COLUMN IF NOT EXISTS state_lgd_code TEXT,
  ADD COLUMN IF NOT EXISTS district_lgd_code TEXT,
  ADD COLUMN IF NOT EXISTS taluk_lgd_code TEXT;
```

The new columns must also be added to `buildSurveyInsertQuery().columns`. The new columns are nullable, so existing clients keep working. Column types are proposals; check them against the real schema, which was not supplied.
