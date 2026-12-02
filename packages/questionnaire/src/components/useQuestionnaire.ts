import { useMemo, useState } from 'react';

import {
  addInstance as appendInstance,
  getAnswer,
  instanceTitle,
  removeInstance as dropInstance,
  setAnswer as applyAnswer,
  syncInstances,
} from '../answers';
import {
  computeVisibility,
  countInactiveAnswers,
  isApplicable,
  partitionAnswers,
  type Visibility,
} from '../conditions';
import {
  type Answers,
  type AnswerValue,
  type ChoiceOption,
  indexQuestions,
  isChoiceQuestion,
  type OptionCatalogs,
  type QuestionnaireDefinition,
  resolveOptions,
  type ResponseAnswers,
  type Section,
} from '../definition';
import { getProgress, listPages, type Progress } from '../progress';
import type { DraftSnapshot } from '../storage';
import {
  type AnswerError,
  findError,
  type PageRef,
  type ValidationOptions,
  type ValidationResult,
  validateQuestionnaire,
  type ValidatorRegistry,
} from '../validation';

export interface UseQuestionnaireOptions {
  readonly definition: QuestionnaireDefinition;
  readonly initialAnswers?: ResponseAnswers;
  /** Page to resume at. */
  readonly initialPosition?: PageRef | null;
  readonly validators?: ValidatorRegistry;
  readonly catalogs?: OptionCatalogs;
  /** Ids (codes) for repeat instances; defaults to `instance-N`. */
  readonly generateInstanceId?: () => string;
  /** Called after every answer or navigation change, e.g. to feed an autosave. */
  readonly onChange?: (snapshot: DraftSnapshot) => void;
  /** Start on the review (all errors shown) instead of the questions. */
  readonly initialMode?: QuestionnaireMode;
}

export type QuestionnaireMode = 'questions' | 'review';

export interface QuestionnairePage {
  readonly page: PageRef;
  readonly section: Section;
}

export interface QuestionnaireController {
  readonly definition: QuestionnaireDefinition;
  readonly answers: ResponseAnswers;
  /** Applicable answers only: what would be submitted. */
  readonly submittedAnswers: ResponseAnswers;
  /** Stored answers to questions that currently do not apply. Kept, never submitted. */
  readonly inactiveAnswerCount: number;
  readonly visibility: Visibility;
  readonly validation: ValidationResult;
  readonly progress: Progress;
  readonly mode: QuestionnaireMode;
  readonly singlePage: boolean;
  /** Every page with applicable questions, in navigation order. */
  readonly pages: readonly QuestionnairePage[];
  /** Pages shown now: one, or all for `single_page`. */
  readonly visiblePages: readonly QuestionnairePage[];
  readonly currentIndex: number;
  readonly isFirstPage: boolean;
  readonly isLastPage: boolean;
  /** Question to focus after a jump. */
  readonly focus: { readonly questionId: string; readonly instanceId: string | null } | null;
  /** Display name of an instance, e.g. "Household member 2 · Ravi". */
  instanceTitle(instanceId: string): string;
  getAnswer(questionId: string, instanceId?: string | null): AnswerValue | undefined;
  /** Options that currently apply to a choice question (inline, or catalog filtered by its parent). */
  optionsFor(questionId: string, instanceId?: string | null): readonly ChoiceOption[];
  /** Errors appear after the user tries to leave a page (or opens review), then update live. */
  errorFor(questionId: string, instanceId?: string | null): AnswerError | undefined;
  setAnswer(questionId: string, value: AnswerValue | null, instanceId?: string | null): void;
  /** Adds a repeat instance and opens its first page. */
  addInstance(): string;
  /** Deletes a repeat instance and its answers. Only on an explicit user action. */
  removeInstance(instanceId: string): void;
  /** Validates the visible page(s). Moves on, or to review after the last page, only if valid. */
  next(): boolean;
  previous(): void;
  goToPage(page: PageRef): void;
  /** Opens the question's page and focuses it. Used by review and error summaries. */
  goToQuestion(questionId: string, instanceId?: string | null): void;
  openReview(): void;
}

const pageKey = (page: PageRef) => `${page.instanceId ?? ''}/${page.sectionId}`;

/** State and navigation for filling in one response. UI-agnostic: pair it with `QuestionnaireForm`. */
export function useQuestionnaire({
  definition,
  initialAnswers = { shared: {}, instances: [] },
  initialPosition = null,
  validators,
  catalogs,
  generateInstanceId,
  onChange,
}: UseQuestionnaireOptions): QuestionnaireController {
  const singlePage = definition.layout === 'single_page';
  const [answers, setAnswers] = useState<ResponseAnswers>(initialAnswers);
  const [position, setPosition] = useState<PageRef | null>(initialPosition);
  const [mode, setMode] = useState<QuestionnaireMode>('questions');
  const [revealed, setRevealed] = useState<ReadonlySet<string> | 'all'>(() => new Set());
  const [focus, setFocus] = useState<QuestionnaireController['focus']>(null);

  const options = useMemo<ValidationOptions>(
    () => ({
      ...(validators === undefined ? {} : { validators }),
      ...(catalogs === undefined ? {} : { catalogs }),
    }),
    [validators, catalogs],
  );
  const visibility = useMemo(() => computeVisibility(definition, answers), [definition, answers]);
  const validation = useMemo(
    () => validateQuestionnaire(definition, answers, options, visibility),
    [definition, answers, options, visibility],
  );
  const progress = useMemo(
    () => getProgress(definition, answers, options, visibility, validation),
    [definition, answers, options, visibility, validation],
  );
  const { applicable, inactive } = useMemo(
    () => partitionAnswers(definition, answers, visibility),
    [definition, answers, visibility],
  );
  const pages = useMemo(
    () => listPages(definition, answers, visibility),
    [definition, answers, visibility],
  );

  const found =
    position === null ? -1 : pages.findIndex(({ page }) => pageKey(page) === pageKey(position));
  const currentIndex = singlePage ? 0 : Math.max(0, found);
  const visiblePages = singlePage ? pages : pages.slice(currentIndex, currentIndex + 1);
  const currentPosition = pages[currentIndex]?.page ?? null;

  const notify = (nextAnswers: ResponseAnswers, nextPosition: PageRef | null) =>
    onChange?.({ answers: nextAnswers, position: singlePage ? null : nextPosition });

  const moveTo = (page: PageRef | null, nextAnswers = answers) => {
    setPosition(page);
    notify(nextAnswers, page);
  };

  const reveal = (keys: readonly string[]) =>
    setRevealed((current) => (current === 'all' ? current : new Set([...current, ...keys])));

  const firstPageOf = (instanceId: string, inPages: readonly QuestionnairePage[]) =>
    inPages.find(({ page }) => page.instanceId === instanceId)?.page ?? null;

  const scopeFor = (instanceId: string | null): Answers => {
    const scope: Record<string, AnswerValue> = {};
    for (const [id, value] of Object.entries(answers.shared))
      if (visibility.shared.has(id)) scope[id] = value;
    if (instanceId !== null) {
      for (const [id, value] of Object.entries(getAnswersOf(answers, instanceId))) {
        if (isApplicable(visibility, id, instanceId)) scope[id] = value;
      }
    }
    return scope;
  };

  return {
    definition,
    answers,
    submittedAnswers: applicable,
    inactiveAnswerCount: countInactiveAnswers(inactive),
    visibility,
    validation,
    progress,
    mode,
    singlePage,
    pages,
    visiblePages,
    currentIndex,
    isFirstPage: singlePage || currentIndex === 0,
    isLastPage: singlePage || currentIndex >= pages.length - 1,
    focus,

    instanceTitle: (instanceId) => instanceTitle(definition, answers, instanceId),

    getAnswer: (questionId, instanceId) =>
      getAnswer(answers, instanceId == null ? { questionId } : { questionId, instanceId }),

    optionsFor(questionId, instanceId) {
      const question = indexQuestions(definition).get(questionId)?.question;
      return question !== undefined && isChoiceQuestion(question)
        ? resolveOptions(question, scopeFor(instanceId ?? null), catalogs)
        : [];
    },

    errorFor(questionId, instanceId) {
      const error = findError(validation, questionId, instanceId ?? undefined);
      if (error === undefined) return undefined;
      return revealed === 'all' || revealed.has(pageKey(error)) ? error : undefined;
    },

    setAnswer(questionId, value, instanceId) {
      const changed = applyAnswer(
        definition,
        answers,
        instanceId == null ? { questionId } : { questionId, instanceId },
        value,
      );
      const countId = definition.repeat?.countQuestionId;
      const nextAnswers =
        countId === undefined
          ? changed
          : syncInstances(
              definition,
              changed,
              computeVisibility(definition, changed).shared.has(countId),
              generateInstanceId,
            );
      setAnswers(nextAnswers);
      notify(nextAnswers, currentPosition);
    },

    addInstance() {
      const { response: nextAnswers, instanceId } =
        generateInstanceId === undefined
          ? appendInstance(definition, answers)
          : appendInstance(definition, answers, generateInstanceId());
      setAnswers(nextAnswers);
      setMode('questions');
      setFocus(null);
      moveTo(firstPageOf(instanceId, listPages(definition, nextAnswers)), nextAnswers);
      return instanceId;
    },

    removeInstance(instanceId) {
      const nextAnswers = dropInstance(answers, instanceId);
      setAnswers(nextAnswers);
      moveTo(currentPosition?.instanceId === instanceId ? null : currentPosition, nextAnswers);
    },

    next() {
      const keys = visiblePages.map(({ page }) => pageKey(page));
      reveal(keys);
      const first = validation.errors.find((error) => keys.includes(pageKey(error)));
      if (first !== undefined) {
        setFocus({ questionId: first.questionId, instanceId: first.instanceId });
        return false;
      }
      setFocus(null);
      if (singlePage || currentIndex >= pages.length - 1) {
        setRevealed('all');
        setMode('review');
      } else {
        moveTo(pages[currentIndex + 1]?.page ?? null);
      }
      return true;
    },

    previous() {
      setFocus(null);
      if (mode === 'review') setMode('questions');
      else if (!singlePage && currentIndex > 0) moveTo(pages[currentIndex - 1]?.page ?? null);
    },

    goToPage(page) {
      setMode('questions');
      setFocus(null);
      moveTo(page);
    },

    goToQuestion(questionId, instanceId) {
      const target = pages.find(
        ({ page, section }) =>
          page.instanceId === (instanceId ?? null) &&
          section.questions.some((question) => question.id === questionId),
      );
      if (target === undefined) return;
      setMode('questions');
      setFocus({ questionId, instanceId: instanceId ?? null });
      reveal([pageKey(target.page)]);
      moveTo(target.page);
    },

    openReview() {
      setRevealed('all');
      setFocus(null);
      setMode('review');
    },
  };
}

function getAnswersOf(response: ResponseAnswers, instanceId: string): Answers {
  return response.instances.find((instance) => instance.id === instanceId)?.answers ?? {};
}
