import { isEmptyAnswer } from './answers';
import { computeVisibility, isApplicable, type Visibility } from './conditions';
import type { QuestionnaireDefinition, ResponseAnswers, Section } from './definition';
import {
  findError,
  type PageRef,
  type ValidationOptions,
  type ValidationResult,
  validateQuestionnaire,
} from './validation';

/**
 * - `not_started`: no applicable question answered yet.
 * - `in_progress`: some answers, but required questions are still unanswered.
 * - `has_errors`: at least one answer breaks a rule other than "required".
 * - `complete`: every applicable question is valid.
 */
export type SectionStatus = 'not_started' | 'in_progress' | 'has_errors' | 'complete';

export interface PageProgress extends PageRef {
  readonly title: string;
  /** Applicable questions on this page, in display order. */
  readonly questionIds: readonly string[];
  readonly answeredCount: number;
  readonly totalCount: number;
  readonly errorCount: number;
  readonly status: SectionStatus;
}

export interface Progress {
  /** Pages with applicable questions: shared sections, then each instance's sections. */
  readonly pages: readonly PageProgress[];
  readonly answeredCount: number;
  readonly totalCount: number;
  /** Answered share of applicable questions, 0-100, rounded down. */
  readonly percent: number;
  /** True when every applicable question is valid: the response is ready for submission. */
  readonly complete: boolean;
  /** Applicable questions without an answer, in display order. */
  readonly unanswered: readonly {
    readonly questionId: string;
    readonly instanceId: string | null;
  }[];
}

/** Every page with at least one applicable question, in navigation order. */
export function listPages(
  definition: QuestionnaireDefinition,
  response: ResponseAnswers,
  visibility: Visibility = computeVisibility(definition, response),
): { readonly page: PageRef; readonly section: Section }[] {
  const pages: { page: PageRef; section: Section }[] = [];
  const add = (section: Section, instanceId: string | null) => {
    if (section.questions.some((q) => isApplicable(visibility, q.id, instanceId ?? undefined))) {
      pages.push({ page: { sectionId: section.id, instanceId }, section });
    }
  };
  for (const section of definition.sections) if (section.repeatable !== true) add(section, null);
  for (const instance of response.instances) {
    for (const section of definition.sections)
      if (section.repeatable === true) add(section, instance.id);
  }
  return pages;
}

/** Progress over applicable questions only; questions that do not apply never count. */
export function getProgress(
  definition: QuestionnaireDefinition,
  response: ResponseAnswers,
  options: ValidationOptions = {},
  visibility: Visibility = computeVisibility(definition, response),
  validation: ValidationResult = validateQuestionnaire(definition, response, options, visibility),
): Progress {
  const pages: PageProgress[] = [];
  const unanswered: { questionId: string; instanceId: string | null }[] = [];
  let answeredCount = 0;
  let totalCount = 0;

  for (const { page, section } of listPages(definition, response, visibility)) {
    const instanceId = page.instanceId ?? undefined;
    const answers =
      instanceId === undefined
        ? response.shared
        : (response.instances.find((instance) => instance.id === instanceId)?.answers ?? {});
    const questions = section.questions.filter((q) => isApplicable(visibility, q.id, instanceId));
    let answered = 0;
    let errors = 0;
    let ruleErrors = 0;
    for (const question of questions) {
      if (isEmptyAnswer(answers[question.id]))
        unanswered.push({ questionId: question.id, instanceId: page.instanceId });
      else answered += 1;
      const error = findError(validation, question.id, instanceId);
      if (error !== undefined) {
        errors += 1;
        if (error.code !== 'required') ruleErrors += 1;
      }
    }
    pages.push({
      ...page,
      title: section.title,
      questionIds: questions.map((question) => question.id),
      answeredCount: answered,
      totalCount: questions.length,
      errorCount: errors,
      status:
        errors === 0
          ? 'complete'
          : ruleErrors > 0
            ? 'has_errors'
            : answered === 0
              ? 'not_started'
              : 'in_progress',
    });
    answeredCount += answered;
    totalCount += questions.length;
  }

  return {
    pages,
    answeredCount,
    totalCount,
    percent: totalCount === 0 ? 100 : Math.floor((answeredCount / totalCount) * 100),
    complete: validation.valid,
    unanswered,
  };
}

/** The first applicable question needing attention (missing or invalid), or `null`. */
export function findFirstIncomplete(
  validation: ValidationResult,
): { readonly questionId: string; readonly instanceId: string | null } | null {
  const first = validation.errors[0];
  return first === undefined
    ? null
    : { questionId: first.questionId, instanceId: first.instanceId };
}
