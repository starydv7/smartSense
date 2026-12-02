import { AppError } from '@smartsense/core';

import type { AnswerError } from './validation';

/**
 * - `invalid_definition`: a definition failed schema validation.
 * - `invalid_answers`: answers do not match the definition (unknown ids or wrong value types).
 * - `incomplete`: a response cannot be completed because answers are missing or invalid.
 * - `version_conflict`: a definition with the same id and version but different content exists.
 * - `not_found`: the response or definition does not exist.
 * - `not_editable`: the response is completed; reopen it before changing answers.
 * - `invalid_import`: import data is malformed or incompatible.
 * - `invalid_transition`: a survey phase change that the state machine does not allow.
 */
export type QuestionnaireErrorKind =
  | 'invalid_definition'
  | 'invalid_answers'
  | 'incomplete'
  | 'version_conflict'
  | 'not_found'
  | 'not_editable'
  | 'invalid_import'
  | 'invalid_transition';

/** One structural problem. `path` locates it, e.g. `sections[0].questions[2].type`. */
export interface Issue {
  readonly path: string;
  readonly message: string;
}

export interface QuestionnaireErrorOptions {
  readonly issues?: readonly Issue[];
  readonly answerErrors?: readonly AnswerError[];
  readonly cause?: unknown;
}

const maxIssues = 50;

/** Expected questionnaire failure. Messages contain ids and paths, never answer values. */
export class QuestionnaireError extends AppError {
  readonly kind: QuestionnaireErrorKind;
  readonly issues: readonly Issue[];
  /** Per-question validation failures, for `incomplete`. */
  readonly answerErrors: readonly AnswerError[];

  constructor(
    kind: QuestionnaireErrorKind,
    message: string,
    options: QuestionnaireErrorOptions = {},
  ) {
    const issues = (options.issues ?? []).slice(0, maxIssues);
    const answerErrors = options.answerErrors ?? [];
    super('VALIDATION', message, {
      details: {
        kind,
        ...(issues.length === 0 ? {} : { issues }),
        ...(answerErrors.length === 0
          ? {}
          : { questionIds: answerErrors.map((error) => error.questionId) }),
      },
      cause: options.cause,
    });
    this.name = 'QuestionnaireError';
    this.kind = kind;
    this.issues = issues;
    this.answerErrors = answerErrors;
  }
}

export function isQuestionnaireError(value: unknown): value is QuestionnaireError {
  return value instanceof QuestionnaireError;
}

/** Builds an error whose message summarizes the first few issues. */
export function errorWithIssues(
  kind: QuestionnaireErrorKind,
  intro: string,
  issues: readonly Issue[],
): QuestionnaireError {
  const summary = issues
    .slice(0, 3)
    .map((issue) => `${issue.path} ${issue.message}`)
    .join('; ');
  const more = issues.length > 3 ? ` (and ${issues.length - 3} more)` : '';
  return new QuestionnaireError(kind, `${intro}: ${summary}${more}.`, { issues });
}
