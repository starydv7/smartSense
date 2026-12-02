# Implementation plan

## Done in Phase 2 (each step tested before the next)

| Step | Work                                                                          | Result                                       |
| ---- | ----------------------------------------------------------------------------- | -------------------------------------------- |
| 1    | Audit: code, tests, backend controller                                        | IMPLEMENTATION_AUDIT.md                      |
| 2    | Recovery policy and failure kinds (`recovery.ts`, `SpeechRecognitionError`)   | QA-REC-\*                                    |
| 3    | Automatic full-list fallback, multi-select partials, close/reopen list        | QA-FB-\*, QA-MS-\*, QA-UI-FB-\*, QA-UI-MS-01 |
| 4    | State machine (`phase.ts`), wired into the conversation UI                    | QA-SM-\*                                     |
| 5    | Q26 fix (definition v2), `survey_rows` contract check                         | QA-Q26-\*, QA-API-01                         |
| 6    | Surplus person records (Q10/Q11 changes): explicit removal                    | QA-BR-Q10, QA-BR-Q11, QA-UI-RM-01            |
| 7    | Persistence: conversation sessions (migration 2), immediate autosave, restore | QA-PERSIST-\*                                |
| 8    | Outbox with idempotent record ids (migration 3), completion flow              | QA-SYNC-\*                                   |
| 9    | Image type/size checks matching the server                                    | QA-IMG-01                                    |
| 10   | Branch matrix tests for every specified branch                                | QA-BR-\*                                     |

## Next, once inputs arrive (in this order)

| Step | Needs                                                      | Work                                                                                                                                              |
| ---- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| A    | Master lists (KB-09)                                       | Fill `catalogs.ts` (states/districts/taluks with LGD codes, PHC/UPHC, occupations EN+KN, 180 antibiotics EN+KN). Add Q7 "Block" for Bengaluru.    |
| B    | API answers OQ-1 to OQ-4                                   | Implement `SyncTransport` with HTTPS and a token. Wire `recoverInterrupted` and `process` at start-up and on reconnect. Add a sync status screen. |
| C    | Backend migration (DATABASE_CONTRACT.md)                   | The backend team adds the dropped columns. Remove them from the "dropped" list.                                                                   |
| D    | Decision KB-08                                             | Optional "voice only on the phone" setting.                                                                                                       |
| E    | Approval for an OCR dependency                             | e.g. ML Kit text recognition as `PhotoServices.recognizeText`, with candidate matching against the medicine list and blur/dark checks.            |
| F    | ABHA API and credentials                                   | "Create ABHA" and verification of `abha_official_name` / `abha_name_verified`.                                                                    |
| G    | Kannada review                                             | Native review of number words, letter names and commands. Kannada question wording (KB-07).                                                       |
| H    | Answers to the open questions in QUESTIONNAIRE_COVERAGE.md | Adjust which sections repeat per person, and Q45 Others.                                                                                          |

Every step ends with: `npx prettier --check .`, `npx eslint . --max-warnings=0`, `pnpm typecheck`, `pnpm check:deps` and `npx jest --ci --forceExit`. Then a device test with `npx expo run:android`.
