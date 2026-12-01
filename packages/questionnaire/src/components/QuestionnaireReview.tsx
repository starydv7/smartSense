import { View } from 'react-native';

import { Button, Text, useTheme } from '@smartsense/ui';

import { isApplicable } from '../conditions';
import { findFirstIncomplete, type PageProgress, type SectionStatus } from '../progress';
import { findError } from '../validation';
import { formatAnswer } from './formatAnswer';
import type { QuestionnaireController } from './useQuestionnaire';

export interface QuestionnaireReviewProps {
  readonly questionnaire: QuestionnaireController;
  /** Omit to hide the submit button. */
  readonly onSubmit?: () => void;
  readonly submitLabel?: string;
  readonly submitting?: boolean;
  /** Hides edit actions, e.g. for a completed response. */
  readonly readOnly?: boolean;
}

const statusLabels: Readonly<Record<SectionStatus, string>> = {
  complete: 'Complete',
  in_progress: 'Incomplete',
  not_started: 'Not started',
  has_errors: 'Needs attention',
};

/**
 * Review of every applicable answer: shared sections first, then each repeat instance.
 * Lists what needs attention, links each answer back to its question, and adds or
 * removes instances. Submission stays disabled until everything applicable is valid.
 */
export function QuestionnaireReview({
  questionnaire,
  onSubmit,
  submitLabel = 'Submit',
  submitting = false,
  readOnly = false,
}: QuestionnaireReviewProps) {
  const { colors, spacing, radius, sizes } = useTheme();
  const { definition, progress, validation } = questionnaire;
  const firstIncomplete = findFirstIncomplete(validation);
  const attention = validation.errors.length;
  // When a count question drives the records, they are added from that answer, not by hand.
  const hasRepeat =
    definition.repeat !== undefined && definition.repeat.countQuestionId === undefined;
  const itemLabel = definition.repeat?.itemLabel ?? '';

  const renderPage = (pageProgress: PageProgress) => {
    const section = definition.sections.find(
      (candidate) => candidate.id === pageProgress.sectionId,
    );
    if (section === undefined) return null;
    const instanceId = pageProgress.instanceId ?? undefined;
    return (
      <View key={`${instanceId ?? ''}/${section.id}`} style={{ gap: spacing.md }}>
        <View style={{ gap: spacing.xxs }}>
          <Text variant="heading">{section.title}</Text>
          <Text
            variant="caption"
            color={
              pageProgress.status === 'complete'
                ? 'success'
                : pageProgress.status === 'has_errors'
                  ? 'danger'
                  : 'textSecondary'
            }
          >
            {`${statusLabels[pageProgress.status]} · ${pageProgress.answeredCount}/${pageProgress.totalCount} answered`}
          </Text>
        </View>
        {section.questions
          .filter((question) => isApplicable(questionnaire.visibility, question.id, instanceId))
          .map((question) => {
            const error = findError(validation, question.id, instanceId);
            return (
              <View key={question.id} style={{ gap: spacing.xxs }}>
                <Text variant="label">{question.label}</Text>
                <Text color={error === undefined ? 'textSecondary' : 'danger'}>
                  {formatAnswer(
                    question,
                    questionnaire.getAnswer(question.id, instanceId),
                    questionnaire.optionsFor(question.id, instanceId),
                    definition.yesNoLabels,
                  )}
                </Text>
                {error === undefined || readOnly ? null : (
                  <Text variant="caption" color="danger">
                    {error.message}
                  </Text>
                )}
                {readOnly ? null : (
                  <Button
                    title="Edit"
                    variant="ghost"
                    accessibilityLabel={`Edit ${question.label}${instanceId === undefined ? '' : `, ${questionnaire.instanceTitle(instanceId)}`}`}
                    onPress={() => questionnaire.goToQuestion(question.id, instanceId)}
                    style={{ alignSelf: 'flex-start' }}
                  />
                )}
              </View>
            );
          })}
      </View>
    );
  };

  const card = {
    gap: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: sizes.borderWidth,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  };

  return (
    <View style={{ gap: spacing.xl }}>
      <View style={{ gap: spacing.sm }}>
        <Text variant="title">Review your answers</Text>
        <Text color="textSecondary">{`${progress.answeredCount} of ${progress.totalCount} applicable questions answered.`}</Text>
        {attention > 0 && !readOnly ? (
          <View style={{ gap: spacing.sm }}>
            <Text color="danger" accessibilityRole="alert">
              {`${attention} ${attention === 1 ? 'question needs' : 'questions need'} attention before you can submit.`}
            </Text>
            {firstIncomplete === null ? null : (
              <Button
                title="Go to first question needing attention"
                variant="secondary"
                onPress={() =>
                  questionnaire.goToQuestion(firstIncomplete.questionId, firstIncomplete.instanceId)
                }
              />
            )}
          </View>
        ) : null}
        {questionnaire.inactiveAnswerCount > 0 && !readOnly ? (
          <Text variant="caption" color="textSecondary">
            {`${questionnaire.inactiveAnswerCount} answer(s) belong to questions that no longer apply. They are kept in the draft but will not be submitted.`}
          </Text>
        ) : null}
      </View>

      {progress.pages.some((page) => page.instanceId === null) ? (
        <View style={card}>
          {progress.pages.filter((page) => page.instanceId === null).map(renderPage)}
        </View>
      ) : null}

      {questionnaire.answers.instances.map((instance) => (
        <View key={instance.id} testID={`review-instance-${instance.id}`} style={card}>
          <Text variant="title">{questionnaire.instanceTitle(instance.id)}</Text>
          {progress.pages.filter((page) => page.instanceId === instance.id).map(renderPage)}
          {readOnly ? null : (
            <Button
              title={`Remove ${questionnaire.instanceTitle(instance.id)}`}
              variant="ghost"
              onPress={() => questionnaire.removeInstance(instance.id)}
            />
          )}
        </View>
      ))}

      {hasRepeat && !readOnly ? (
        <View style={{ gap: spacing.sm }}>
          {questionnaire.answers.instances.length === 0 ? (
            <Text color="textSecondary">{`No ${itemLabel.toLowerCase()} added yet.`}</Text>
          ) : null}
          <Button
            title={`Add ${itemLabel.toLowerCase()}`}
            variant="secondary"
            fullWidth
            onPress={() => questionnaire.addInstance()}
          />
        </View>
      ) : null}

      {onSubmit === undefined || readOnly ? null : (
        <View style={{ gap: spacing.md }}>
          <Button
            title={submitLabel}
            size="large"
            fullWidth
            loading={submitting}
            disabled={!progress.complete}
            onPress={onSubmit}
          />
          <Button
            title="Back to questions"
            variant="ghost"
            fullWidth
            onPress={questionnaire.previous}
          />
        </View>
      )}
    </View>
  );
}
