# @smartsense/questionnaire

Configuration-driven questionnaire engine. Questions are plain JSON definitions; the
engine renders them, evaluates conditions, validates answers, and saves drafts to the
local SQLite database (`@smartsense/database`). Everything runs on the device; nothing
is sent to a server.

Depends on `@smartsense/core`, `@smartsense/types`, `@smartsense/ui` and `@smartsense/database`.

## Definitions

A definition has an `id`, a `version`, and ordered `sections` of ordered `questions`.
Sections marked `repeatable: true` are answered separately for each repeat instance
(for example each household member) and must come after the shared sections.

| Question type   | Stored answer         | Rules                        |
| --------------- | --------------------- | ---------------------------- |
| `text`          | string                | `minLength`, `maxLength`     |
| `number`        | whole number          | `min`, `max`                 |
| `date`          | `YYYY-MM-DD` string   | `minDate`, `maxDate`         |
| `yes_no`        | boolean               |                              |
| `single_choice` | option value          | must be a listed option      |
| `multi_choice`  | option values (array) | `minSelected`, `maxSelected` |

Every question also supports `required`, `helpText`, `defaultValue`, `visibleWhen`,
`messages` (per-rule overrides) and `customRules` (named validators the app registers;
definitions never contain code). `parseDefinition` validates untrusted JSON and rejects
unknown types and properties, duplicate ids, and conditions that refer to later
questions (which also rules out circular conditions).

## Answers

```ts
interface ResponseAnswers {
  shared: Answers; // answered once
  instances: { id: string; answers: Answers }[]; // one entry per repeat instance
}
```

Conditions in a repeatable section see that instance's answers plus the shared answers,
never another instance's.

**Inactive answers.** When a question stops applying, its answer is kept in the draft
(so it returns if the parent answer changes back) but is never validated or submitted.
On completion, applicable answers become `answers` and the rest are stored separately as
`inactiveAnswers`.

## Persistence

Add `questionnaireMigration(n)` to the app's migration list, then use
`createResponseStore({ database })`: `createDraft`, `saveDraft`, `openResponse`,
`findLatestDraft`, `completeResponse` (refuses while anything applicable is missing or
invalid), `reopenResponse`, `exportResponses` and `importResponses`.
`createDraftAutosave` debounces saves. Each response stores the definition version it
was created with, and a snapshot of that definition, so old responses are never
reinterpreted by newer versions.

## Rendering

`useQuestionnaire({ definition, initialAnswers, onChange })` holds state and navigation;
`<QuestionnaireForm questionnaire={...} onSubmit={...} />` renders pages, progress,
review, correction, and adding or removing repeat instances.
