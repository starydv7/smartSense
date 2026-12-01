import { View } from 'react-native';

import { Button, Text, useTheme } from '@smartsense/ui';

import { QuestionField } from './QuestionField';
import { QuestionnaireReview } from './QuestionnaireReview';
import type { QuestionnaireController } from './useQuestionnaire';

export interface QuestionnaireFormProps {
  readonly questionnaire: QuestionnaireController;
  /** Called from the review step when every applicable answer is valid. */
  readonly onSubmit?: () => void;
  readonly submitLabel?: string;
  readonly submitting?: boolean;
  /** Shows answers without inputs, e.g. for a completed response. */
  readonly readOnly?: boolean;
}

/**
 * Renders a questionnaire from its definition: progress, the current page (or every
 * page for `single_page`), navigation and the review step. Has no screen chrome, so
 * place it inside a scrollable `Screen`.
 */
export function QuestionnaireForm({
  questionnaire,
  onSubmit,
  submitLabel,
  submitting = false,
  readOnly = false,
}: QuestionnaireFormProps) {
  const { colors, spacing, radius } = useTheme();
  const { definition, progress, visiblePages, singlePage } = questionnaire;

  if (questionnaire.mode === 'review' || readOnly) {
    return (
      <QuestionnaireReview
        questionnaire={questionnaire}
        readOnly={readOnly}
        submitting={submitting}
        {...(onSubmit === undefined ? {} : { onSubmit })}
        {...(submitLabel === undefined ? {} : { submitLabel })}
      />
    );
  }

  const pageErrors = visiblePages.reduce(
    (total, { page, section }) =>
      total +
      section.questions.filter(
        (question) => questionnaire.errorFor(question.id, page.instanceId) !== undefined,
      ).length,
    0,
  );

  return (
    <View style={{ gap: spacing.xl }}>
      <View style={{ gap: spacing.sm }}>
        <Text variant="title">{definition.title}</Text>
        {definition.description === undefined ? null : (
          <Text color="textSecondary">{definition.description}</Text>
        )}
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel="Questionnaire progress"
          accessibilityValue={{ min: 0, max: 100, now: progress.percent }}
          style={{ gap: spacing.xs }}
        >
          <Text variant="caption" color="textSecondary">
            {singlePage
              ? `${progress.percent}% complete`
              : `Page ${questionnaire.currentIndex + 1} of ${questionnaire.pages.length} · ${progress.percent}% complete`}
          </Text>
          <View
            style={{
              height: spacing.xs,
              borderRadius: radius.full,
              backgroundColor: colors.surfaceMuted,
            }}
          >
            <View
              style={{
                width: `${progress.percent}%`,
                height: spacing.xs,
                borderRadius: radius.full,
                backgroundColor: colors.primary,
              }}
            />
          </View>
        </View>
      </View>

      {visiblePages.map(({ page, section }) => {
        const instanceId = page.instanceId;
        return (
          <View key={`${instanceId ?? ''}/${section.id}`} style={{ gap: spacing.lg }}>
            <View style={{ gap: spacing.xxs }}>
              {instanceId === null ? null : (
                <Text variant="label" color="primary">
                  {questionnaire.instanceTitle(instanceId)}
                </Text>
              )}
              <Text variant="heading">{section.title}</Text>
              {section.description === undefined ? null : (
                <Text variant="caption" color="textSecondary">
                  {section.description}
                </Text>
              )}
            </View>
            {section.questions.map((question) => {
              const applies =
                instanceId === null
                  ? questionnaire.visibility.shared.has(question.id)
                  : questionnaire.visibility.instances.get(instanceId)?.has(question.id) === true;
              if (!applies) return null;
              const error = questionnaire.errorFor(question.id, instanceId)?.message;
              return (
                <QuestionField
                  key={question.id}
                  question={question}
                  value={questionnaire.getAnswer(question.id, instanceId)}
                  onChange={(value) => questionnaire.setAnswer(question.id, value, instanceId)}
                  options={questionnaire.optionsFor(question.id, instanceId)}
                  {...(definition.yesNoLabels === undefined
                    ? {}
                    : { yesNoLabels: definition.yesNoLabels })}
                  autoFocus={
                    questionnaire.focus?.questionId === question.id &&
                    questionnaire.focus.instanceId === instanceId
                  }
                  {...(error === undefined ? {} : { error })}
                />
              );
            })}
          </View>
        );
      })}

      <View style={{ gap: spacing.md }}>
        {pageErrors > 0 ? (
          <Text color="danger" accessibilityRole="alert">
            {`Fix ${pageErrors} ${pageErrors === 1 ? 'answer' : 'answers'} to continue.`}
          </Text>
        ) : null}
        <Button
          title={questionnaire.isLastPage ? 'Review answers' : 'Next'}
          size="large"
          fullWidth
          onPress={() => questionnaire.next()}
        />
        {questionnaire.isFirstPage ? null : (
          <Button title="Previous" variant="secondary" fullWidth onPress={questionnaire.previous} />
        )}
      </View>
    </View>
  );
}
