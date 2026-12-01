import { View } from 'react-native';

import { Button, Text, useTheme } from '@smartsense/ui';

import { instanceTitle } from '../answers';
import { computeVisibility, isApplicable } from '../conditions';
import type { ConversationContext, Cursor } from '../conversation';
import {
  type Answers,
  type AnswerValue,
  isChoiceQuestion,
  resolveOptions,
  type ResponseAnswers,
  type Section,
} from '../definition';
import { findError, validateQuestionnaire } from '../validation';
import { formatAnswer } from './formatAnswer';

export interface SurveyReviewProps {
  readonly context: ConversationContext;
  readonly answers: ResponseAnswers;
  /** Reopens one question in the conversation for correction. */
  readonly onCorrect: (cursor: Cursor) => void;
}

/**
 * The populated form, shown inside the conversation when it ends: household answers,
 * then every person's answers, only for questions that apply. Problems are flagged and
 * every answer can be corrected through the conversation.
 */
export function SurveyReview({ context, answers, onCorrect }: SurveyReviewProps) {
  const { colors, spacing, radius, sizes } = useTheme();
  const { definition } = context;
  const visibility = computeVisibility(definition, answers);
  const validation = validateQuestionnaire(definition, answers, {
    ...(context.validators === undefined ? {} : { validators: context.validators }),
    ...(context.catalogs === undefined ? {} : { catalogs: context.catalogs }),
  });

  const scopeFor = (instanceId: string | null): Answers => {
    const scope: Record<string, AnswerValue> = {};
    for (const [id, value] of Object.entries(answers.shared))
      if (visibility.shared.has(id)) scope[id] = value;
    const own =
      instanceId === null
        ? {}
        : (answers.instances.find((i) => i.id === instanceId)?.answers ?? {});
    for (const [id, value] of Object.entries(own))
      if (isApplicable(visibility, id, instanceId ?? undefined)) scope[id] = value;
    return scope;
  };

  const block = (
    title: string,
    sections: readonly Section[],
    own: Answers,
    instanceId: string | null,
  ) => {
    const scope = scopeFor(instanceId);
    return (
      <View
        key={instanceId ?? 'shared'}
        testID={`survey-review-${instanceId ?? 'shared'}`}
        style={{
          gap: spacing.md,
          padding: spacing.lg,
          borderRadius: radius.lg,
          borderWidth: sizes.borderWidth,
          borderColor: colors.border,
          backgroundColor: colors.surface,
        }}
      >
        <Text variant="heading">{title}</Text>
        {sections.flatMap((section) =>
          section.questions
            .filter((question) => isApplicable(visibility, question.id, instanceId ?? undefined))
            .map((question) => {
              const error = findError(validation, question.id, instanceId ?? undefined);
              const options = isChoiceQuestion(question)
                ? resolveOptions(question, scope, context.catalogs)
                : [];
              return (
                <View key={question.id} style={{ gap: spacing.xxs }}>
                  <Text variant="caption" color="textSecondary">
                    {question.id}
                  </Text>
                  <Text variant="label">{question.label}</Text>
                  <Text color={error === undefined ? 'textPrimary' : 'danger'}>
                    {formatAnswer(question, own[question.id], options, definition.yesNoLabels)}
                  </Text>
                  {error === undefined ? null : (
                    <Text variant="caption" color="danger">
                      {error.message}
                    </Text>
                  )}
                  <Button
                    title="Change"
                    variant="ghost"
                    accessibilityLabel={`Change ${question.id}${instanceId === null ? '' : `, ${instanceTitle(definition, answers, instanceId)}`}`}
                    onPress={() => onCorrect({ questionId: question.id, instanceId })}
                    style={{ alignSelf: 'flex-start' }}
                  />
                </View>
              );
            }),
        )}
      </View>
    );
  };

  const shared = definition.sections.filter((section) => section.repeatable !== true);
  const repeated = definition.sections.filter((section) => section.repeatable === true);
  return (
    <View style={{ gap: spacing.lg }}>
      {block(shared.map((section) => section.title).join(' · '), shared, answers.shared, null)}
      {answers.instances.map((instance) =>
        block(
          instanceTitle(definition, answers, instance.id),
          repeated,
          instance.answers,
          instance.id,
        ),
      )}
      {validation.valid ? null : (
        <Text color="danger" accessibilityRole="alert">
          {`${validation.errors.length} answer(s) need attention before the survey can be saved.`}
        </Text>
      )}
    </View>
  );
}
