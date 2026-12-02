# Implementation audit (Phase 2)

Audit date: 2026-12-01. Branch `AI-engine-conversation`, last commit `b4ce797` (Milestone 4). Phase 2 work is uncommitted.

Status labels:

- **VERIFIED**: IMPLEMENTED_AND_VERIFIED. The execution path exists and automated tests exercise it.
- **NOT_TESTED**: IMPLEMENTED_NOT_TESTED. The code exists but no automated test runs it. Device-only paths are in this group.
- **PARTIAL**: PARTIALLY_IMPLEMENTED.
- **MISSING**: NOT_IMPLEMENTED.
- **BLOCKED**: BLOCKED_BY_MISSING_REQUIREMENT.

"Verified" always means verified by Jest on Node. Nothing in this document has been run on a phone.

## 1. Project structure and versions

| Item         | Finding                                                                                                                    |
| ------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Repository   | pnpm monorepo: `apps/mobile` plus `packages/{types,core,ui,platform,database,questionnaire}`                               |
| Runtime      | Expo SDK 58 (`expo ~58.1.0`), React Native 0.88.1, React 19.3, TypeScript ~6.0                                             |
| Navigation   | expo-router stack: `index`, `survey`, `settings`, `ui-catalog`, `+not-found` (`apps/mobile/app`)                           |
| Native build | Speech recognition, camera and SQLite need a development build (`npx expo run:android`). Voice does not run in Expo Go.    |
| Backend      | Not in this repo. The only source available is `Downloads\surveyRowsController (4).js` (Express + PostgreSQL), 24-10-2025. |

## 2. Feature inventory

| #   | Area                                    | Status     | Execution path / evidence                                                                                                                                                                                                 |
| --- | --------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Conversational UI                       | VERIFIED   | `packages/questionnaire/src/components/ConversationalSurvey.tsx`, rendered by `apps/mobile/app/survey.tsx`. Tests: `survey.test.tsx`.                                                                                     |
| 2   | Voice capture (STT)                     | NOT_TESTED | `apps/mobile/services/speech.ts` (`deviceRecognizer`, expo-speech-recognition). Error classification is tested (QA-REC-11). The native module is mocked in Jest, so real capture has never run.                           |
| 3   | TTS                                     | NOT_TESTED | `deviceSpeech` (expo-speech). Always speaks `en-IN`; see KNOWN_BUGS KB-07.                                                                                                                                                |
| 4   | AI integration                          | PARTIAL    | `AnswerUnderstanding` interface with fallback to the rules (QA-REC-09, QA-REC-10). No AI provider is connected, deliberately: there is no authorised data-processing flow (see section 4).                                |
| 5   | Kannada/English normalisation           | VERIFIED   | `language.ts`: Kannada digits, letter names, number words 0–199 and option labels. Tests: `language.test.ts`, `chwSurvey.test.ts`, QA-MS-03. The Kannada word lists have not been reviewed by a Kannada speaker.          |
| 6   | Approved synonym matching               | BLOCKED    | Only the exact English and Kannada option labels (and their parts) are matched. No approved synonym list was supplied, so none was invented.                                                                              |
| 7   | Question schema and rendering           | VERIFIED   | `definition.ts`, `schema.ts`, `QuestionField.tsx`. CHW definition v2 in `apps/mobile/questionnaires/chw/definition.ts`.                                                                                                   |
| 8   | Conditional branching                   | VERIFIED   | `conditions.ts`. Every branch in the spec has a test (QA-BR-\*); see CONVERSATION_ENGINE.md §1.                                                                                                                           |
| 9   | Automatic dropdown fallback             | VERIFIED   | `conversation.ts` (`recover`, `FallbackState`) and `ConversationalSurvey` (`fallback-selector`). Tests QA-FB-\*, QA-UI-FB-\*.                                                                                             |
| 10  | Multi-select partial matching           | VERIFIED   | `matchOptions` and `state.partial`, pre-ticked in the full list. Tests QA-MS-\*, QA-UI-MS-01.                                                                                                                             |
| 11  | Searchable master lists                 | PARTIAL    | `SearchableChoice` works and is tested with test-only data. **Every master list is empty** (`catalogs.ts`), so Q5–Q7, Q9, Q15 and Q24 cannot be answered in the real app.                                                 |
| 12  | Failure classification and retry policy | VERIFIED   | `recovery.ts` (`decideRecovery`, configurable `RetryPolicy`) and `recordCaptureFailure`. Tests QA-REC-\*, QA-UI-REC-\*.                                                                                                   |
| 13  | Conversation state machine              | VERIFIED   | `phase.ts` (24 phases and a transition table). The UI moves through it and exposes `survey-phase`. Tests QA-SM-\*, QA-UI-FB-01. The OCR phases exist only in the table, because there is no OCR.                          |
| 14  | SQLite schema and migrations            | VERIFIED   | Migrations 1 (questionnaire tables), 2 (`conversation_sessions`) and 3 (`sync_outbox`), in `apps/mobile/services/database.ts`. Tests: `services.test.ts`, `sync.test.ts`, `storage.test.ts`.                              |
| 15  | Draft persistence and restore           | VERIFIED   | `survey.tsx` saves each confirmed change at once (autosave with a 0 ms delay). `restoreConversation` restores the position. Tests QA-PERSIST-\*. On Jest, app restart is simulated by unmounting and remounting.          |
| 16  | Outbox sync with idempotency            | PARTIAL    | `sync.ts` (`createOutbox`) has stable record ids, backoff, auth/rejected states and crash recovery. Tests QA-SYNC-\*. **No transport exists**: endpoint URLs and auth are unknown, so nothing is ever sent.               |
| 17  | Backend API and authentication          | BLOCKED    | Route paths, base URL and the login/token flow are not available. See API_CONTRACT.md.                                                                                                                                    |
| 18  | Prescription photo                      | VERIFIED   | Camera/gallery, copied into private storage, file type and size checked against the server rules (QA-IMG-01), human review checkbox required.                                                                             |
| 19  | Prescription OCR                        | MISSING    | `PhotoServices.recognizeText` is not provided. No OCR engine is installed: on-device OCR needs a new native dependency, which needs approval. Names are entered by hand and reviewed.                                     |
| 20  | Image blur/dark/rotation detection      | MISSING    | Needs image analysis that is not available without a new dependency.                                                                                                                                                      |
| 21  | ABHA                                    | PARTIAL    | Q16 and the ABHA number/year-of-birth fields work with validation. "Create ABHA", ABHA verification (`abha_official_name`, `abha_name_verified`) and any ABDM API are BLOCKED: no API, credentials or flow were supplied. |
| 22  | Household / multiple individuals        | VERIFIED   | Q11 creates person records; each record has a permanent UUID `individual_code`. Surplus records are removed only on request (QA-BR-Q10, QA-BR-Q11, QA-UI-RM-01).                                                          |
| 23  | Error handling and logging              | VERIFIED   | `@smartsense/core` logger with redaction, global error handler, app error boundary. Survey logs contain error names only, never answers.                                                                                  |
| 24  | Q26 data mapping                        | VERIFIED   | Fixed: Q26 → `self_medicine_name`, independent of Q23 `medicine_name` (QA-Q26-01, QA-Q26-02). The `survey_rows` endpoint still drops it (backend change needed).                                                          |
| 25  | Q7 label "Block" for Bengaluru          | BLOCKED    | Needs the exact district value(s) that mean Bengaluru from the master list.                                                                                                                                               |
| 26  | Local DB encryption                     | MISSING    | `smartsense.db` and the prescription images are in app-private storage but not encrypted at rest.                                                                                                                         |

## 3. What changed in Phase 2

- `recovery.ts` (new): failure kinds, `RetryPolicy`, `decideRecovery`.
- `phase.ts` (new): the 24-phase state machine, the transition table and step paths.
- `sync.ts` (new): `buildSubmission` and the outbox with idempotent record ids.
- `conversation.ts`:
  - `fallback` and `attempts` in the conversation state.
  - Automatic selector on no match or ambiguous answers.
  - `recordCaptureFailure`, `openSelector`, `closeSelector`.
  - AI output that is not understood is reprocessed with the rules.
  - `surplusInstances` and `removePerson`.
  - `saveConversation` and `restoreConversation`.
- `storage.ts`: `conversationSessionMigration`. `saveDraft` stores the conversation in the same transaction as the answers. Added `getConversation`.
- `speech.ts`: `SpeechRecognitionError` with a failure kind.
- `QuestionField.tsx`: `expanded` mode (full list, with search for long lists). Photo errors now show their message.
- `SurveyReview.tsx`: errors on hidden questions are shown, and person records can be removed on request.
- App:
  - CHW definition v2 (Q26 `dbKey`).
  - `contract.ts`: the `survey_rows` column list.
  - Image rules in `photos.ts` and recognizer error codes in `speech.ts`.
  - `services/sync.ts`.
  - The survey screen is persistent and resumable.

## 4. Security and privacy review

| Topic                          | Finding                                                                                                                                                                                                                                               |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authentication / authorisation | The app has no login. The backend takes `asha_id` from `req.user` (token), so a client cannot submit as another ASHA. Read endpoints filter by `asha_id` in some queries but not all (e.g. `getSurveyDataById` was not reviewed in full).             |
| ASHA-level access              | The device database is single-user. If a phone is shared, all drafts on it are visible.                                                                                                                                                               |
| ABHA and personal identifiers  | Stored in plain text in SQLite (app-private storage, not encrypted).                                                                                                                                                                                  |
| Prescription images            | Copied to `Documents/prescriptions` (app-private, not encrypted). Never written into the database or logs.                                                                                                                                            |
| Logging                        | Answer values are never logged. The outbox `last_error` holds only the failure kind and the transport's message.                                                                                                                                      |
| Speech audio                   | **Risk.** When the phone has no offline speech pack for the language, Android's recognizer may send the audio to Google. Health answers would then reach an external service without a documented data-processing agreement. Decision needed (KB-08). |
| External AI                    | None connected. `UnderstandingRequest` contains only the current question, its options and the utterance, never other answers.                                                                                                                        |
| Transport security             | Not applicable yet (no transport). It must use HTTPS with a bearer token.                                                                                                                                                                             |
| Retention / deletion           | Synced outbox rows and completed responses are kept indefinitely. No retention rule was supplied.                                                                                                                                                     |
