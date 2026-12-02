# Developer handover: conversational CHW survey

## Where things are

| Concern                                 | File                                                                   |
| --------------------------------------- | ---------------------------------------------------------------------- |
| Questionnaire source (wording, rules)   | `apps/mobile/questionnaires/chw/QUESTIONS.md`                          |
| Machine definition (v2)                 | `apps/mobile/questionnaires/chw/definition.ts`                         |
| Master lists (empty)                    | `apps/mobile/questionnaires/chw/catalogs.ts`                           |
| Backend column list                     | `apps/mobile/questionnaires/chw/contract.ts`                           |
| Conversation logic (pure, no UI)        | `packages/questionnaire/src/conversation.ts`                           |
| Failure handling / retry limits         | `packages/questionnaire/src/recovery.ts`                               |
| State machine                           | `packages/questionnaire/src/phase.ts`                                  |
| Matching, Kannada digits and numbers    | `packages/questionnaire/src/language.ts`                               |
| Assistant wording                       | `packages/questionnaire/src/prompts.ts`                                |
| Drafts, conversation sessions           | `packages/questionnaire/src/storage.ts`                                |
| Submission records, outbox              | `packages/questionnaire/src/sync.ts`                                   |
| Conversation screen component           | `packages/questionnaire/src/components/ConversationalSurvey.tsx`       |
| App screen (draft load, save, complete) | `apps/mobile/app/survey.tsx`                                           |
| Device speech, photos, sync wiring      | `apps/mobile/services/{speech,photos,sync,database,questionnaires}.ts` |

## Rules to keep

1. Business rules stay in `packages/questionnaire/src/*.ts`, never in components.
2. An AI provider implements `AnswerUnderstanding`, and receives only the current question, its options and the utterance. Its output is always validated and confirmed. Do not add one without an approved data-processing flow.
3. Never invent options, synonyms or master data. Unknowns go in the docs as blockers.
4. Any change to `definition.ts` that changes the payload → bump `version`.
5. Migrations are append-only (`apps/mobile/services/database.ts`).
6. Do not log answer values.

## Commands

```powershell
pnpm install
pnpm typecheck
npx eslint . --max-warnings=0
npx prettier --check .
pnpm check:deps
npx jest --ci --forceExit
npx expo run:android   # development build; needed for voice, camera and SQLite
```

## Known gaps

See KNOWN_BUGS.md (KB-07 to KB-13, BE-01 to BE-05) and the "Next" table in IMPLEMENTATION_PLAN.md. In short:

- **No survey can be completed in the real app** until the master lists exist.
- Nothing is sent until the API questions are answered.
- There is no OCR and no ABHA integration.
- Voice has never run on a phone in this project.
