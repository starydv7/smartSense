# Conversation engine

Code: `packages/questionnaire/src`. Everything below runs on the phone, offline.

## Principles

- **AI understands; rules decide.** `AnswerUnderstanding` (rule-based by default) only proposes an `Interpretation`. `applyInterpretation` then:
  - rejects proposals for another question;
  - drops any option value that is not approved;
  - validates the value with the questionnaire rules;
  - offers it for confirmation.
- **Only confirmed answers are written.** `confirm` re-validates, then `setAnswer`. `respond`/`propose` only set `state.pending`, which is never persisted.
- **Nothing is guessed.** An unmatched or ambiguous answer never becomes an option, Others included. It opens the full approved list.

## 1. Branch dependency matrix

Source: `visibleWhen` in `apps/mobile/questionnaires/chw/definition.ts`. Visibility is recalculated after every confirmed answer (`computeVisibility`). Answers to questions that no longer apply stay in the draft (so a parent change can be undone) but are never validated or submitted. Their `inapplicableValue` is submitted instead, where one is defined.

| Parent | Condition             | Dependents shown                     | When hidden, submitted as                   | Test         |
| ------ | --------------------- | ------------------------------------ | ------------------------------------------- | ------------ |
| Q10    | = Yes                 | Q11, and the person loop (Q11 count) | Q11 → `0`; no person records                | QA-BR-Q10    |
| Q11    | count                 | N person records (Q12–Q46 each)      | Surplus records are removed only on request | QA-BR-Q11    |
| Q16    | = Yes                 | Q16_abha_number, Q16_year_of_birth   | Omitted                                     | QA-BR-Q16    |
| Q17    | includes Others       | Q17_other                            | Omitted                                     | QA-BR-Q17    |
| Q19    | = Yes                 | Q20, Q23, Q24 (then Q21/Q22/Q25/Q26) | Q24 → `[]`; others omitted                  | QA-BR-Q19    |
| Q20    | ≠ Self (and answered) | Q21                                  | Omitted                                     | QA-BR-Q20    |
| Q20    | = Self                | Q25                                  | Omitted                                     | QA-BR-Q20    |
| Q21    | = Yes                 | Q22 (photo)                          | Omitted; no attachment                      | QA-BR-Q21    |
| Q25    | = Yes                 | Q26                                  | Omitted                                     | QA-Q26-02    |
| Q27    | = No                  | Q28                                  | Omitted                                     | QA-BR-Q27    |
| Q28    | = Other               | Q28_other                            | Omitted                                     | QA-BR-Q27    |
| Q35    | = Others              | Q35_other                            | Omitted                                     | QA-BR-OTHERS |
| Q40    | = Other               | Q40_other                            | Omitted                                     | QA-BR-OTHERS |
| Q44    | = Yes                 | Q45                                  | `"N/A"`                                     | QA-BR-Q44    |
| Q46    | includes Others       | Q46_other                            | Omitted                                     | QA-BR-OTHERS |
| Q5/Q6  | (option filter)       | Q6 options by Q5, Q7 options by Q6   | —                                           | chwSurvey    |

Hiding cascades: a condition only sees earlier answers that apply. So hiding Q20 also hides Q21, Q22, Q25 and Q26.

## 2. State machine

`phase.ts` defines 24 phases and an explicit transition table, `PHASE_TRANSITIONS`. `transition(from, to)` throws `invalid_transition` for anything not in the table. `stepPhases` computes the path of every conversation step and checks each hop. `ConversationalSurvey` moves through these paths, shows the current phase (`testID="survey-phase"`), and reports illegal transitions through `onPhaseError`. The tests assert that this callback is never called.

```mermaid
stateDiagram-v2
  [*] --> SESSION_CREATED
  SESSION_CREATED --> HOUSEHOLD_IN_PROGRESS
  SESSION_CREATED --> INDIVIDUAL_IN_PROGRESS
  SESSION_CREATED --> FINAL_REVIEW
  HOUSEHOLD_IN_PROGRESS --> QUESTION_PRESENTED
  INDIVIDUAL_IN_PROGRESS --> QUESTION_PRESENTED
  QUESTION_PRESENTED --> AWAITING_INPUT
  QUESTION_PRESENTED --> DOCUMENT_CAPTURE
  AWAITING_INPUT --> CAPTURING_AUDIO
  AWAITING_INPUT --> NORMALIZING: typed
  AWAITING_INPUT --> VALIDATING: picked on screen
  CAPTURING_AUDIO --> TRANSCRIBING
  CAPTURING_AUDIO --> AWAITING_INPUT: capture failed, retry
  CAPTURING_AUDIO --> AWAITING_MANUAL_INPUT: retries exhausted
  CAPTURING_AUDIO --> FALLBACK_SELECTOR_OPEN: retries exhausted (choice)
  TRANSCRIBING --> NORMALIZING
  NORMALIZING --> MATCHING_OPTIONS: choice question
  NORMALIZING --> VALIDATING
  MATCHING_OPTIONS --> VALIDATING
  MATCHING_OPTIONS --> FALLBACK_SELECTOR_OPEN: no match / ambiguous
  VALIDATING --> AWAITING_CONFIRMATION
  VALIDATING --> AWAITING_INPUT: rule broken, retry
  VALIDATING --> AWAITING_MANUAL_INPUT
  FALLBACK_SELECTOR_OPEN --> VALIDATING: option picked
  AWAITING_MANUAL_INPUT --> NORMALIZING
  DOCUMENT_CAPTURE --> OCR_PROCESSING
  OCR_PROCESSING --> OCR_REVIEW
  OCR_REVIEW --> VALIDATING
  DOCUMENT_CAPTURE --> VALIDATING
  AWAITING_CONFIRMATION --> ANSWER_SAVED: confirmed
  AWAITING_CONFIRMATION --> QUESTION_PRESENTED: rejected
  ANSWER_SAVED --> BRANCH_EVALUATION
  BRANCH_EVALUATION --> QUESTION_PRESENTED
  BRANCH_EVALUATION --> INDIVIDUAL_IN_PROGRESS
  BRANCH_EVALUATION --> FINAL_REVIEW
  FINAL_REVIEW --> QUESTION_PRESENTED: correct an answer
  FINAL_REVIEW --> READY_TO_SUBMIT
  READY_TO_SUBMIT --> SUBMITTING
  SUBMITTING --> SUBMITTED
  SUBMITTING --> PENDING_SYNC
  SUBMITTING --> SYNC_FAILED
  SUBMITTING --> READY_TO_SUBMIT: saving on the phone failed
  PENDING_SYNC --> SUBMITTING
  SYNC_FAILED --> SUBMITTING
  SUBMITTED --> [*]
```

The diagram shows the main paths. The full table is `PHASE_TRANSITIONS`; for example, every waiting phase also accepts the command buttons (repeat, back, skip).

- `OCR_PROCESSING` and `OCR_REVIEW` are in the table, but the UI never enters them: there is no OCR engine.
- In the app, completing a survey queues it in the outbox and ends in `PENDING_SYNC`.

## 3. Failure and recovery matrix

`decideRecovery(question, failure, attempts, policy)` in `recovery.ts`:

| Failure                                                   | Counter       | Before the limit     | At the limit                  | Limit (default) |
| --------------------------------------------------------- | ------------- | -------------------- | ----------------------------- | --------------- |
| `permission_denied`                                       | capture       | —                    | Manual / list immediately     | 0               |
| `language_unsupported`                                    | capture       | —                    | Switch language or type       | 0               |
| `no_speech`, `empty_transcript`, `stt_failure`, `network` | capture       | Retry by voice       | Manual / list                 | 2 in a row      |
| `no_match`, `ambiguous`                                   | understanding | —                    | Full list immediately         | 0               |
| `not_understood` (text/number)                            | understanding | Retry by voice       | Manual, transcript pre-filled | 2               |
| `invalid_answer` (text/number)                            | validation    | Show the rule, retry | Manual, transcript pre-filled | 3               |
| `invalid_answer` (choice, e.g. Q41 > 2)                   | validation    | —                    | Full list immediately         | 0               |

"Manual / list" means the full approved list for choice questions (yes/no, single, multi, Q11's number list), and the keyboard or on-screen control otherwise. Voice is never disabled: "Speak" always works, and hands-free resumes after any input.

## 4. Automatic dropdown fallback

1. The transcript is kept in `state.fallback.transcript` and shown as "Heard: …".
2. Deterministic normalisation and matching (`matchOptions`) run against the English and Kannada labels. AI output is reprocessed by the rules if the AI did not understand it.
3. If still unmatched or ambiguous, `state.fallback = { mode: 'selector', … }`. The screen replaces the compact control with the full list (`QuestionField expanded`).
4. All approved options are shown: radio buttons for up to 8, a search box with every option listed above 8, and the whole catalog for master lists.
5. For multi-select, options already matched (`state.partial`) are pre-ticked.
6. A pick is validated (`propose`) and read back for confirmation. The list stays open, so rejecting the pick returns to the same list.
7. The answer is saved only on confirmation. The list closes when the question changes, or on "Close list", which leaves the question unanswered.

The list appears in the conversation screen below the messages, not as a modal. It stays visible while the assistant speaks.
