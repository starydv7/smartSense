import { useState } from 'react';
import { View } from 'react-native';

import { Button, Text, TextField, useTheme } from '@smartsense/ui';

import {
  changeAnswer,
  confirm,
  type ConversationContext,
  type ConversationEvent,
  type ConversationState,
  type ConversationStep,
  currentQuestion,
  goBack,
  hear,
  propose,
} from '../conversation';
import { instanceTitle } from '../answers';
import { QuestionField } from './QuestionField';

export interface ConversationPanelProps {
  readonly context: ConversationContext;
  readonly state: ConversationState;
  /** Called with every new state; persist it (e.g. autosave the confirmed answers). */
  readonly onStateChange: (state: ConversationState) => void;
  /** Called when every applicable question has been gone through. */
  readonly onFinished?: () => void;
}

function describeEvent(event: ConversationEvent | null): { text: string; tone: 'danger' | 'success' | 'textSecondary' } | null {
  if (event === null) return null;
  switch (event.kind) {
    case 'interpreted':
      return { text: `You answered: ${event.display}. Is this correct?`, tone: 'textSecondary' };
    case 'unmatched':
      return {
        text: `${event.matched.length > 0 ? `Recognised: ${event.matched.join(', ')}. ` : ''}Not recognised: "${event.unmatched.join('", "')}". Please say it again or choose from the list.`,
        tone: 'danger',
      };
    case 'ambiguous':
      return { text: `That could mean: ${event.candidates.join('; ')}. Please be more specific.`, tone: 'danger' };
    case 'invalid':
      return { text: event.message, tone: 'danger' };
    case 'not_spoken':
      return { text: 'This question is answered on screen, not by voice. Use the control below.', tone: 'danger' };
    case 'confirmed':
      return { text: 'Answer saved.', tone: 'success' };
    case 'skipped':
      return { text: 'Question skipped.', tone: 'textSecondary' };
    case 'changed':
      return { text: 'Please give the answer again.', tone: 'textSecondary' };
    case 'went_back':
      return { text: 'Back to the previous question.', tone: 'textSecondary' };
    case 'nothing_to_confirm':
      return { text: 'There is no answer to confirm yet.', tone: 'danger' };
  }
}

/**
 * Asks one question at a time. Every answer, typed, spoken (as text) or chosen on
 * screen, is read back for confirmation before it is saved; "change answer" and
 * "go back" work at any point. Questions that do not apply are never asked.
 */
export function ConversationPanel({ context, state, onStateChange, onFinished }: ConversationPanelProps) {
  const { spacing } = useTheme();
  const [utterance, setUtterance] = useState('');
  const [event, setEvent] = useState<ConversationEvent | null>(null);
  const asked = currentQuestion(context, state);

  const apply = (step: ConversationStep) => {
    setEvent(step.event);
    onStateChange(step.state);
    if ((step.event.kind === 'confirmed' || step.event.kind === 'skipped') && step.event.next === null) onFinished?.();
  };

  const message = describeEvent(event);

  if (asked === null) {
    return (
      <View style={{ gap: spacing.lg }}>
        <Text variant="heading">All applicable questions have been answered.</Text>
        <Text color="textSecondary">Review the answers before completing.</Text>
        {state.history.length === 0 ? null : <Button title="Go back" variant="secondary" onPress={() => apply(goBack(state))} />}
      </View>
    );
  }

  const { question } = asked;
  const spoken = question.voice !== false;
  const shown = state.pending?.value ?? asked.answer;

  return (
    <View style={{ gap: spacing.lg }}>
      <View style={{ gap: spacing.xxs }}>
        <Text variant="label" color="primary">
          {asked.instanceId === null
            ? asked.section.title
            : `${instanceTitle(context.definition, state.response, asked.instanceId)} · ${asked.section.title}`}
        </Text>
        <Text variant="caption" color="textSecondary">
          {`${question.id}${question.required === true ? '' : ' · optional'}`}
        </Text>
      </View>

      <QuestionField
        question={question}
        value={shown}
        options={asked.options}
        {...(context.definition.yesNoLabels === undefined ? {} : { yesNoLabels: context.definition.yesNoLabels })}
        onChange={(value) => apply(propose(context, state, value))}
      />

      {spoken ? (
        <View style={{ gap: spacing.sm }}>
          <TextField
            label="Spoken answer (or type it)"
            helperText='Say or type the answer. You can also say "change answer" or "go back".'
            value={utterance}
            onChangeText={setUtterance}
            returnKeyType="send"
            onSubmitEditing={() => {
              apply(hear(context, state, utterance));
              setUtterance('');
            }}
          />
          <Button
            title="Send"
            variant="secondary"
            disabled={utterance.trim() === ''}
            onPress={() => {
              apply(hear(context, state, utterance));
              setUtterance('');
            }}
          />
        </View>
      ) : null}

      {message === null ? null : (
        <Text color={message.tone} accessibilityRole="alert" accessibilityLiveRegion="polite">
          {message.text}
        </Text>
      )}

      <View style={{ gap: spacing.sm }}>
        {state.pending === null ? null : (
          <>
            <Button title={`Confirm: ${state.pending.display}`} size="large" fullWidth onPress={() => apply(confirm(context, state))} />
            <Button title="Change answer" variant="secondary" fullWidth onPress={() => apply(changeAnswer(state))} />
          </>
        )}
        {question.required === true ? null : (
          <Button title="Skip (optional)" variant="ghost" fullWidth onPress={() => apply(hear(context, state, 'skip'))} />
        )}
        {state.history.length === 0 ? null : (
          <Button title="Go back" variant="ghost" fullWidth onPress={() => apply(goBack(state))} />
        )}
      </View>
    </View>
  );
}
