# Test execution report (Phase 2)

Generated from Jest's JSON output (`C:\Temp\jest.json`) by a script, not written by hand. Each test's preconditions, input and expected result are in its source at the given line: the helper chain (`household`, `toQ17`, `toQ19`, `finishPerson`) sets the preconditions, and the assertions are the expected results. "Actual" is Jest's recorded status.

Other checks in the same run:

- `npx prettier --check .`: passed.
- `npx eslint . --max-warnings=0`: passed.
- `pnpm typecheck`: passed.
- `pnpm check:deps`: passed.

**Not covered by automation:**

- Real speech recognition and TTS on a phone (the native modules are mocked).
- Camera and gallery.
- A real app kill: restart is simulated by unmounting and remounting the screen against the same SQLite database.
- Any backend call: no transport exists, so the outbox tests use a scripted transport that proves only the local logic.
- Local database failure (R).

Run started 2026-12-01T11:20:18.479Z. Command: `npx jest --ci --forceExit --json` at the repository root. Result: **334/334 passed, 0 failed**, 36/36 suites.

## Phase 2 tests (with IDs)

| ID            | Subsystem                                           | Test (input → expected)                                                                                | Actual | Evidence (source)                                        |
| ------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------ | -------------------------------------------------------- |
| QA-Q26-01     | data integrity                                      | submits Q26 as self_medicine_name, independent of Q23 medicine_name                                    | PASS   | `apps/mobile/__tests__/chwSurvey.test.ts:475`            |
| QA-Q26-02     | data integrity                                      | does not submit Q26 when Q25 = No, and keeps Q23                                                       | PASS   | `apps/mobile/__tests__/chwSurvey.test.ts:491`            |
| QA-SYNC-01    | buildSubmission                                     | lists photos as attachments instead of copying them into the records                                   | PASS   | `packages/questionnaire/src/__tests__/sync.test.ts:82`   |
| QA-SYNC-02    | outbox                                              | queues once per response with a record id per person, kept across corrections                          | PASS   | `packages/questionnaire/src/__tests__/sync.test.ts:135`  |
| QA-SYNC-03    | outbox                                              | marks an accepted item synced and never deletes it                                                     | PASS   | `packages/questionnaire/src/__tests__/sync.test.ts:156`  |
| QA-SYNC-04    | outbox                                              | retries a timed-out item later with the same idempotency key and record ids                            | PASS   | `packages/questionnaire/src/__tests__/sync.test.ts:172`  |
| QA-SYNC-05    | outbox                                              | waits for login after an auth failure and for a person after a rejection                               | PASS   | `packages/questionnaire/src/__tests__/sync.test.ts:194`  |
| QA-SYNC-06    | outbox                                              | gives up after maxAttempts temporary failures, keeping the data                                        | PASS   | `packages/questionnaire/src/__tests__/sync.test.ts:211`  |
| QA-SYNC-07    | outbox                                              | recovers items left sending by a crash, and refuses to change an item while it is sent                 | PASS   | `packages/questionnaire/src/__tests__/sync.test.ts:225`  |
| QA-SYNC-08    | outbox                                              | runs one processing pass at a time                                                                     | PASS   | `packages/questionnaire/src/__tests__/sync.test.ts:236`  |
| QA-PERSIST-05 | conversation sessions                               | saves the conversation position with the answers in one transaction                                    | PASS   | `packages/questionnaire/src/__tests__/sync.test.ts:248`  |
| QA-SM-01      | phase transition table                              | defines transitions for every phase and only to known phases                                           | PASS   | `packages/questionnaire/src/__tests__/phase.test.ts:29`  |
| QA-SM-02      | phase transition table                              | rejects illegal transitions and treats SUBMITTED as final                                              | PASS   | `packages/questionnaire/src/__tests__/phase.test.ts:37`  |
| QA-SM-03      | phase transition table                              | every phase except SUBMITTED can be left, and every phase can be reached                               | PASS   | `packages/questionnaire/src/__tests__/phase.test.ts:48`  |
| QA-SM-04      | phase transition table                              | submission outcomes                                                                                    | PASS   | `packages/questionnaire/src/__tests__/phase.test.ts:58`  |
| QA-SM-05      | conversation steps follow the state machine         | a new session starts in the household and waits for input                                              | PASS   | `packages/questionnaire/src/__tests__/phase.test.ts:72`  |
| QA-SM-06      | conversation steps follow the state machine         | speech -> transcription -> validation -> confirmation -> save -> branch evaluation                     | PASS   | `packages/questionnaire/src/__tests__/phase.test.ts:83`  |
| QA-SM-07      | conversation steps follow the state machine         | an unmatched choice goes through option matching to the open selector                                  | PASS   | `packages/questionnaire/src/__tests__/phase.test.ts:105` |
| QA-SM-08      | conversation steps follow the state machine         | capture failures return to waiting or open manual input                                                | PASS   | `packages/questionnaire/src/__tests__/phase.test.ts:135` |
| QA-SM-09      | conversation steps follow the state machine         | commands and invalid answers produce legal paths                                                       | PASS   | `packages/questionnaire/src/__tests__/phase.test.ts:152` |
| QA-FB-01      | automatic dropdown fallback                         | opens the full approved list when a single-choice answer matches nothing, keeping the transcript       | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:129` |
| QA-FB-02      | automatic dropdown fallback                         | never maps an unmatched answer to Others or Other                                                      | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:156` |
| QA-FB-03      | automatic dropdown fallback                         | Yes/No: an unmatched answer opens the two choices                                                      | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:167` |
| QA-FB-04      | automatic dropdown fallback                         | a parameter rejected from the list reopens the same list (confirmation rejected)                       | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:175` |
| QA-FB-05      | automatic dropdown fallback                         | closing the list leaves the question unanswered; it can be reopened on request                         | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:187` |
| QA-FB-07      | automatic dropdown fallback                         | an answer naming two single-choice options is ambiguous: candidates shown, list opened, nothing chosen | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:201` |
| QA-FB-06      | automatic dropdown fallback                         | an AI suggestion that is not an approved option is rejected by validation                              | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:219` |
| QA-MS-01      | multi-select partial matching (Q17)                 | keeps matched symptoms, asks only about the unmatched phrase, and opens the full list                  | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:242` |
| QA-MS-02      | multi-select partial matching (Q17)                 | combines a clarification with the symptoms already matched and deduplicates                            | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:271` |
| QA-MS-03      | multi-select partial matching (Q17)                 | accepts mixed Kannada and English in one sentence                                                      | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:280` |
| QA-MS-04      | multi-select partial matching (Q17)                 | Q41 enforces the maximum of two and opens the list                                                     | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:290` |
| QA-REC-01     | failure classification and recovery                 | two consecutive no-speech failures offer manual input; voice can still be retried                      | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:306` |
| QA-REC-02     | failure classification and recovery                 | microphone permission denied offers manual input at once                                               | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:321` |
| QA-REC-03     | failure classification and recovery                 | Kannada recognition unsupported suggests switching language                                            | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:328` |
| QA-REC-04     | failure classification and recovery                 | network and STT failures are retried by voice, then manual                                             | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:335` |
| QA-REC-05     | failure classification and recovery                 | capture failures on a choice question open the full list                                               | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:344` |
| QA-REC-06     | failure classification and recovery                 | retry limits are configurable                                                                          | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:353` |
| QA-REC-07     | failure classification and recovery                 | invalid numbers show the exact rule; manual input after three violations                               | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:361` |
| QA-REC-08     | failure classification and recovery                 | invalid ID: letters in the Family ID are rejected with the rule                                        | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:378` |
| QA-REC-09     | failure classification and recovery                 | an unavailable AI provider falls back to the rules                                                     | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:388` |
| QA-REC-10     | failure classification and recovery                 | a transcript the AI could not understand is reprocessed by the rules before asking again               | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:399` |
| QA-REC-12     | failure classification and recovery                 | required questions cannot be skipped or answered with blank text                                       | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:418` |
| QA-REC-11     | failure classification and recovery                 | maps recognizer error codes to failure kinds                                                           | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:429` |
| QA-PERSIST-02 | restoring a conversation (app restart)              | restores the same question, history, partial matches and open list                                     | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:441` |
| QA-PERSIST-03 | restoring a conversation (app restart)              | an unconfirmed answer is not restored                                                                  | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:454` |
| QA-PERSIST-04 | restoring a conversation (app restart)              | a saved position that no longer applies falls back to the first open question                          | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:467` |
| QA-BR-Q10     | branch dependency matrix                            | Q10 Yes -> No leaves the person record for an explicit decision, then removal completes                | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:484` |
| QA-BR-Q11     | branch dependency matrix                            | lowering Q11 stops asking person questions until the user removes a record                             | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:505` |
| QA-BR-Q10B    | branch dependency matrix                            | a person record cannot be removed while the household answers include it                               | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:519` |
| QA-BR-Q16     | branch dependency matrix                            | Q16 Yes asks ABHA fields; changing to No drops them from the payload                                   | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:525` |
| QA-BR-Q17     | branch dependency matrix                            | Q17 Others requires text; removing Others drops the text                                               | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:545` |
| QA-BR-Q20     | branch dependency matrix                            | Q20 Self -> non-Self switches from Q25 to Q21 and drops Q25/Q26                                        | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:558` |
| QA-BR-Q21     | branch dependency matrix                            | Q21 Yes -> No drops the prescription photo                                                             | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:578` |
| QA-BR-Q19     | branch dependency matrix                            | Q19 Yes -> No hides Q20-Q26 and submits antibiotic_names as []                                         | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:602` |
| QA-BR-Q27     | branch dependency matrix                            | Q27 No asks Q28; changing to Yes drops Q28 and its text                                                | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:616` |
| QA-BR-OTHERS  | branch dependency matrix                            | Q35 Others asks others text                                                                            | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:631` |
| QA-BR-OTHERS  | branch dependency matrix                            | Q40 Others asks other text                                                                             | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:631` |
| QA-BR-OTHERS  | branch dependency matrix                            | Q46 Others asks others text                                                                            | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:631` |
| QA-BR-Q44     | branch dependency matrix                            | Q44 Yes asks Q45; changing to No submits N/A                                                           | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:647` |
| QA-API-01     | submission contract                                 | builds one record per person with household fields, independent people and photo attachments           | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:666` |
| QA-IMG-01     | submission contract                                 | checks prescription images against the server rules                                                    | PASS   | `apps/mobile/__tests__/conversationRecovery.test.ts:695` |
| QA-UI-FB-01   | automatic fallback and recovery in the conversation | opens the full approved list automatically when an answer matches no option                            | PASS   | `apps/mobile/__tests__/survey.test.tsx:284`              |
| QA-UI-MS-01   | automatic fallback and recovery in the conversation | keeps recognised symptoms ticked in the full list and asks about the rest                              | PASS   | `apps/mobile/__tests__/survey.test.tsx:325`              |
| QA-UI-FB-02   | automatic fallback and recovery in the conversation | closing the list keeps the question open                                                               | PASS   | `apps/mobile/__tests__/survey.test.tsx:360`              |
| QA-UI-REC-01  | automatic fallback and recovery in the conversation | hands-free stops listening after two silent turns and offers typing; Speak still works                 | PASS   | `apps/mobile/__tests__/survey.test.tsx:382`              |
| QA-UI-REC-02  | automatic fallback and recovery in the conversation | microphone permission denied stops hands-free at once with its own message                             | PASS   | `apps/mobile/__tests__/survey.test.tsx:414`              |
| QA-UI-RM-01   | automatic fallback and recovery in the conversation | offers explicit removal of a person record that the household answers no longer include                | PASS   | `apps/mobile/__tests__/survey.test.tsx:436`              |
| QA-PERSIST-01 | survey screen                                       | saves each confirmed answer on the phone and resumes at the same question after a restart              | PASS   | `apps/mobile/__tests__/survey.test.tsx:476`              |

## All suites

| Suite                                                      | Tests | Passed | Failed |
| ---------------------------------------------------------- | ----- | ------ | ------ |
| `apps/mobile/__tests__/app.test.tsx`                       | 11    | 11     | 0      |
| `apps/mobile/__tests__/appStore.test.ts`                   | 6     | 6      | 0      |
| `apps/mobile/__tests__/chwSurvey.test.ts`                  | 23    | 23     | 0      |
| `apps/mobile/__tests__/conversationRecovery.test.ts`       | 41    | 41     | 0      |
| `apps/mobile/__tests__/services.test.ts`                   | 6     | 6      | 0      |
| `apps/mobile/__tests__/survey.test.tsx`                    | 14    | 14     | 0      |
| `apps/mobile/__tests__/units.test.ts`                      | 9     | 9      | 0      |
| `packages/core/src/__tests__/config.test.ts`               | 4     | 4      | 0      |
| `packages/core/src/__tests__/errors.test.ts`               | 8     | 8      | 0      |
| `packages/core/src/__tests__/exports.test.ts`              | 1     | 1      | 0      |
| `packages/core/src/__tests__/logger.test.ts`               | 7     | 7      | 0      |
| `packages/core/src/__tests__/result.test.ts`               | 6     | 6      | 0      |
| `packages/database/src/__tests__/autosave.test.ts`         | 6     | 6      | 0      |
| `packages/database/src/__tests__/database.test.ts`         | 8     | 8      | 0      |
| `packages/database/src/__tests__/expo.test.ts`             | 1     | 1      | 0      |
| `packages/database/src/__tests__/exportImport.test.ts`     | 10    | 10     | 0      |
| `packages/database/src/__tests__/exports.test.ts`          | 1     | 1      | 0      |
| `packages/database/src/__tests__/migrations.test.ts`       | 7     | 7      | 0      |
| `packages/database/src/__tests__/repository.test.ts`       | 13    | 13     | 0      |
| `packages/database/src/__tests__/transactions.test.ts`     | 6     | 6      | 0      |
| `packages/platform/src/__tests__/connectivity.test.ts`     | 4     | 4      | 0      |
| `packages/platform/src/__tests__/lifecycle.test.tsx`       | 5     | 5      | 0      |
| `packages/platform/src/__tests__/permissions.test.tsx`     | 9     | 9      | 0      |
| `packages/platform/src/__tests__/platform.test.ts`         | 4     | 4      | 0      |
| `packages/questionnaire/src/__tests__/components.test.tsx` | 13    | 13     | 0      |
| `packages/questionnaire/src/__tests__/engine.test.ts`      | 20    | 20     | 0      |
| `packages/questionnaire/src/__tests__/language.test.ts`    | 11    | 11     | 0      |
| `packages/questionnaire/src/__tests__/phase.test.ts`       | 9     | 9      | 0      |
| `packages/questionnaire/src/__tests__/schema.test.ts`      | 13    | 13     | 0      |
| `packages/questionnaire/src/__tests__/storage.test.ts`     | 15    | 15     | 0      |
| `packages/questionnaire/src/__tests__/sync.test.ts`        | 9     | 9      | 0      |
| `packages/ui/src/__tests__/components.test.tsx`            | 8     | 8      | 0      |
| `packages/ui/src/__tests__/exports.test.ts`                | 2     | 2      | 0      |
| `packages/ui/src/__tests__/feedback.test.tsx`              | 4     | 4      | 0      |
| `packages/ui/src/__tests__/forms.test.tsx`                 | 14    | 14     | 0      |
| `packages/ui/src/__tests__/theme.test.tsx`                 | 6     | 6      | 0      |
