import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, type ScrollViewInstance, View } from 'react-native';

import { Button, Text, TextField, useTheme } from '@smartsense/ui';

import { isEmptyAnswer } from '../answers';
import {
  type AnswerUnderstanding,
  type ConversationContext,
  type ConversationState,
  type ConversationStep,
  currentQuestion,
  type Cursor,
  goTo,
  listSteps,
  propose,
  respond,
  ruleBasedUnderstanding,
  runCommand,
  startConversation,
} from '../conversation';
import { indexQuestions, type ResponseAnswers } from '../definition';
import { eventReply, questionPrompt, shouldAsk } from '../prompts';
import type { SpeechRecognizer, SpeechSynthesizer, SurveyLanguage } from '../speech';
import type { DraftSnapshot } from '../storage';
import { validateQuestionnaire } from '../validation';
import { QuestionField } from './QuestionField';
import { SurveyReview } from './SurveyReview';

export interface ConversationalSurveyProps {
  readonly context: ConversationContext;
  /** Answers to resume from (empty for a new survey). */
  readonly initialAnswers: ResponseAnswers;
  /** Called after every confirmed change; persist it (e.g. through a draft autosave). */
  readonly onAnswersChange?: (snapshot: DraftSnapshot) => void;
  /** Saves the completed survey. Called only when every applicable answer is valid. */
  readonly onComplete: (answers: ResponseAnswers) => Promise<void> | void;
  /** Label of the final confirmation button. */
  readonly completeLabel?: string;
  /** Answer understanding; defaults to the offline rule-based engine. */
  readonly understanding?: AnswerUnderstanding;
  /** Speech-to-text. Without it, answers are typed. */
  readonly recognizer?: SpeechRecognizer;
  /** Text-to-speech for the assistant. Without it, replies are shown only. */
  readonly synthesizer?: SpeechSynthesizer;
  /**
   * Starts listening by itself after the assistant finishes speaking, so the survey runs
   * by voice without tapping. Stops after two turns with no speech; "Speak" restarts it.
   */
  readonly handsFree?: boolean;
}

/** Hands-free listening pauses after this many turns in a row with no speech. */
const maxSilentTurns = 2;

interface Message {
  readonly id: number;
  readonly role: 'assistant' | 'user';
  readonly text: string;
}

type Activity = 'idle' | 'listening' | 'processing' | 'speaking' | 'saving';

/** Questions whose answer can also be given with an on-screen control below the chat. */
const inlineTypes = new Set(['date', 'photo', 'yes_no', 'single_choice', 'multi_choice']);

const positionOf = (context: ConversationContext, cursor: Cursor | null) => {
  if (cursor === null) return null;
  const section = indexQuestions(context.definition).get(cursor.questionId)?.section;
  return section === undefined ? null : { sectionId: section.id, instanceId: cursor.instanceId };
};

/**
 * The conversational survey: the assistant asks each applicable question, understands
 * spoken or typed answers, reads them back for confirmation, and fills in the
 * structured answers as it goes. It ends with an in-conversation review of the whole
 * form and a final confirmation before saving.
 */
export function ConversationalSurvey({
  context,
  initialAnswers,
  onAnswersChange,
  onComplete,
  completeLabel = 'Confirm all answers',
  understanding = ruleBasedUnderstanding,
  recognizer,
  synthesizer,
  handsFree = false,
}: ConversationalSurveyProps) {
  const { colors, spacing, radius } = useTheme();
  const [state, setState] = useState<ConversationState>(() =>
    startConversation(context, initialAnswers),
  );
  const [messages, setMessages] = useState<readonly Message[]>(() => {
    const first = startConversation(context, initialAnswers);
    const resumed =
      Object.keys(initialAnswers.shared).length > 0 || initialAnswers.instances.length > 0;
    return [
      {
        id: 0,
        role: 'assistant',
        text: resumed
          ? "Welcome back. Let's continue the survey where we left off."
          : `Hello! Let's complete the ${context.definition.title}.`,
      },
      { id: 1, role: 'assistant', text: questionPrompt(context, first) },
    ];
  });
  const [draft, setDraft] = useState('');
  const [activity, setActivity] = useState<Activity>('idle');
  const [language, setLanguage] = useState<SurveyLanguage>('en-IN');
  const [voiceAvailable, setVoiceAvailable] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [handsFreeOn, setHandsFreeOn] = useState(handsFree);
  const stateRef = useRef(state);
  const nextId = useRef(2);
  const scroll = useRef<ScrollViewInstance>(null);
  /** Latest values for callbacks that run after speech finishes. */
  const live = useRef<{
    handsFree: boolean;
    voice: boolean;
    silentTurns: number;
    listen: () => Promise<void>;
  }>({
    handsFree: handsFreeOn,
    voice: voiceAvailable,
    silentTurns: 0,
    listen: async () => undefined,
  });

  useEffect(() => {
    let active = true;
    if (recognizer === undefined) return undefined;
    void recognizer.isAvailable(language).then((available) => {
      if (active) setVoiceAvailable(available);
    });
    return () => {
      active = false;
    };
  }, [recognizer, language]);

  useEffect(
    () => () => {
      synthesizer?.stop();
      recognizer?.stop();
    },
    [synthesizer, recognizer],
  );

  /** In hands-free mode, opens the microphone for the current question if it can be answered by voice. */
  const listenIfHandsFree = () => {
    const current = live.current;
    const asked = currentQuestion(context, stateRef.current);
    if (!current.handsFree || !current.voice || current.silentTurns >= maxSilentTurns) return;
    // Also listens while an answer is pending, so the user can say "yes" or "change answer".
    if (asked === null || stateRef.current.paused || asked.question.voice === false) return;
    void current.listen();
  };

  /** Speaks assistant text, then (hands-free) listens for the answer. */
  const announce = (texts: readonly string[]) => {
    if (texts.length === 0) return;
    if (synthesizer === undefined) {
      void Promise.resolve().then(listenIfHandsFree);
      return;
    }
    setActivity('speaking');
    void synthesizer
      .speak(texts.join(' '), 'en-IN')
      .catch(() => undefined)
      .finally(() => {
        setActivity((current) => (current === 'speaking' ? 'idle' : current));
        listenIfHandsFree();
      });
  };

  const add = (role: Message['role'], texts: readonly string[]) => {
    const added = texts.map((text) => ({ id: nextId.current++, role, text }));
    setMessages((current) => [...current, ...added]);
    if (role === 'assistant') announce(texts);
  };

  // Read the greeting and first question aloud once voice availability is known.
  const greeted = useRef(false);
  const greet = useEffectEvent(() => {
    if (greeted.current) return;
    greeted.current = true;
    announce(messages.map((message) => message.text));
  });
  useEffect(() => {
    if (recognizer === undefined || voiceAvailable) greet();
  }, [recognizer, voiceAvailable]);

  const apply = (step: ConversationStep) => {
    const before = stateRef.current;
    stateRef.current = step.state;
    setState(step.state);
    if (step.state.response !== before.response || step.state.cursor !== before.cursor) {
      onAnswersChange?.({
        answers: step.state.response,
        position: positionOf(context, step.state.cursor),
      });
    }
    const replies: string[] = [];
    const reply = eventReply(step.event);
    if (reply !== null) replies.push(reply);
    if (shouldAsk(step.event)) replies.push(questionPrompt(context, step.state, step.event));
    add('assistant', replies);
  };

  const handleUtterance = async (text: string) => {
    const trimmed = text.trim();
    if (trimmed === '') return;
    add('user', [trimmed]);
    setActivity('processing');
    try {
      apply(await respond(context, stateRef.current, trimmed, understanding));
    } finally {
      setActivity((current) => (current === 'processing' ? 'idle' : current));
    }
  };

  const listen = async () => {
    if (recognizer === undefined) return;
    synthesizer?.stop();
    setActivity('listening');
    try {
      const heard = await recognizer.listen(language);
      setActivity('idle');
      if (heard === null || heard.trim() === '') {
        live.current.silentTurns += 1;
        add('assistant', [
          live.current.handsFree && live.current.silentTurns >= maxSilentTurns
            ? 'I did not hear anything, so I stopped listening. Tap "Speak" when you are ready, or type the answer.'
            : 'I did not hear anything. Please say the answer again.',
        ]);
      } else {
        live.current.silentTurns = 0;
        await handleUtterance(heard);
      }
    } catch (error) {
      setActivity('idle');
      // Stop hands-free listening after a failure (e.g. no permission) instead of retrying in a loop.
      live.current.silentTurns = maxSilentTurns;
      add('assistant', [
        error instanceof Error && error.message !== ''
          ? error.message
          : 'Voice input failed. Please try again, or type the answer.',
      ]);
    }
  };

  useEffect(() => {
    live.current.handsFree = handsFreeOn;
    live.current.voice = voiceAvailable;
    live.current.listen = listen;
  });

  const correct = (cursor: Cursor) => {
    const next = goTo(stateRef.current, cursor);
    stateRef.current = next;
    setState(next);
    add('assistant', [`Let's correct that. ${questionPrompt(context, next)}`]);
  };

  const save = async () => {
    setActivity('saving');
    setSaveError(null);
    try {
      await onComplete(stateRef.current.response);
      setSaved(true);
      add('assistant', ['All answers are confirmed. Thank you!']);
    } catch {
      setSaveError('The survey could not be completed. Your answers are kept; please try again.');
    } finally {
      setActivity('idle');
    }
  };

  const asked = currentQuestion(context, state);
  const steps = listSteps(context.definition, state.response);
  const answeredSteps = steps.filter(
    (step) =>
      !isEmptyAnswer(
        (step.instanceId === null
          ? state.response.shared
          : state.response.instances.find((i) => i.id === step.instanceId)?.answers)?.[
          step.questionId
        ],
      ),
  ).length;
  const valid = validateQuestionnaire(context.definition, state.response, {
    ...(context.validators === undefined ? {} : { validators: context.validators }),
    ...(context.catalogs === undefined ? {} : { catalogs: context.catalogs }),
  }).valid;
  const busy = activity === 'processing' || activity === 'listening' || activity === 'saving';
  const activityLabel: Partial<Record<Activity, string>> = {
    listening: 'Listening…',
    processing: 'Understanding your answer…',
    speaking: 'Speaking…',
    saving: 'Saving…',
  };

  return (
    <View style={{ flex: 1, gap: spacing.md }}>
      <View style={{ gap: spacing.xxs }}>
        <Text variant="heading">SmartSense assistant</Text>
        <Text variant="caption" color="textSecondary" testID="survey-progress">
          {`${answeredSteps} of ${steps.length} applicable questions answered`}
          {asked === null ? '' : ` · ${asked.question.id} · ${asked.section.title}`}
        </Text>
      </View>

      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: spacing.sm, paddingBottom: spacing.md }}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
        keyboardShouldPersistTaps="handled"
      >
        {messages.map((message) => (
          <View
            key={message.id}
            accessible
            accessibilityLabel={`${message.role === 'assistant' ? 'Assistant' : 'You'}: ${message.text}`}
            style={{
              alignSelf: message.role === 'assistant' ? 'flex-start' : 'flex-end',
              maxWidth: '85%',
              padding: spacing.md,
              borderRadius: radius.lg,
              backgroundColor: message.role === 'assistant' ? colors.surfaceMuted : colors.primary,
            }}
          >
            <Text color={message.role === 'assistant' ? 'textPrimary' : 'onPrimary'}>
              {message.text}
            </Text>
          </View>
        ))}

        {asked === null ? (
          <View style={{ gap: spacing.md }}>
            <SurveyReview context={context} answers={state.response} onCorrect={correct} />
            {saved ? null : (
              <Button
                title={completeLabel}
                size="large"
                fullWidth
                disabled={!valid || busy}
                loading={activity === 'saving'}
                onPress={() => void save()}
              />
            )}
            {saveError === null ? null : (
              <Text color="danger" accessibilityRole="alert">
                {saveError}
              </Text>
            )}
          </View>
        ) : inlineTypes.has(asked.question.type) && !state.paused ? (
          <QuestionField
            question={asked.question}
            value={state.pending?.value ?? asked.answer}
            options={asked.options}
            {...(context.definition.yesNoLabels === undefined
              ? {}
              : { yesNoLabels: context.definition.yesNoLabels })}
            disabled={busy}
            onChange={(value) => apply(propose(context, stateRef.current, value))}
          />
        ) : null}
      </ScrollView>

      {activityLabel[activity] === undefined ? null : (
        <View
          style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}
          accessibilityLiveRegion="polite"
        >
          <ActivityIndicator color={colors.primary} />
          <Text color="textSecondary">{activityLabel[activity]}</Text>
        </View>
      )}

      {asked === null || saved ? null : (
        <View style={{ gap: spacing.sm }}>
          {state.pending === null ? null : (
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Button
                title="Yes, correct"
                onPress={() => apply(runCommand(context, stateRef.current, 'confirm'))}
                disabled={busy}
              />
              <Button
                title="Change answer"
                variant="secondary"
                onPress={() => apply(runCommand(context, stateRef.current, 'change'))}
                disabled={busy}
              />
            </View>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm }}>
            <View style={{ flex: 1 }}>
              <TextField
                label="Your answer"
                value={draft}
                onChangeText={setDraft}
                placeholder="Type or speak your answer"
                returnKeyType="send"
                disabled={busy}
                onSubmitEditing={() => {
                  const text = draft;
                  setDraft('');
                  void handleUtterance(text);
                }}
              />
            </View>
            <Button
              title="Send"
              disabled={busy || draft.trim() === ''}
              onPress={() => {
                const text = draft;
                setDraft('');
                void handleUtterance(text);
              }}
            />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {recognizer !== undefined && voiceAvailable ? (
              activity === 'listening' ? (
                <Button
                  title="Stop listening"
                  variant="secondary"
                  onPress={() => recognizer.stop()}
                />
              ) : (
                <Button
                  title="Speak"
                  variant="secondary"
                  disabled={busy}
                  onPress={() => {
                    live.current.silentTurns = 0;
                    void listen();
                  }}
                />
              )
            ) : null}
            {recognizer !== undefined && voiceAvailable ? (
              <Button
                title={handsFreeOn ? 'Hands-free: on' : 'Hands-free: off'}
                variant="ghost"
                onPress={() => {
                  live.current.silentTurns = 0;
                  setHandsFreeOn((on) => !on);
                }}
              />
            ) : null}
            {recognizer === undefined ? null : (
              <Button
                title={language === 'en-IN' ? 'Voice: English' : 'Voice: ಕನ್ನಡ'}
                variant="ghost"
                onPress={() => setLanguage((current) => (current === 'en-IN' ? 'kn-IN' : 'en-IN'))}
              />
            )}
            <Button
              title="Repeat"
              variant="ghost"
              disabled={busy}
              onPress={() => apply(runCommand(context, stateRef.current, 'repeat'))}
            />
            <Button
              title="Go back"
              variant="ghost"
              disabled={busy || state.history.length === 0}
              onPress={() => apply(runCommand(context, stateRef.current, 'back'))}
            />
            {asked.question.required === true ? null : (
              <Button
                title="Skip"
                variant="ghost"
                disabled={busy}
                onPress={() => apply(runCommand(context, stateRef.current, 'skip'))}
              />
            )}
            <Button
              title={state.paused ? 'Resume' : 'Pause'}
              variant="ghost"
              onPress={() =>
                apply(runCommand(context, stateRef.current, state.paused ? 'resume' : 'stop'))
              }
            />
          </View>
          {recognizer === undefined || voiceAvailable ? null : (
            <Text variant="caption" color="textSecondary">
              Voice input is not available on this device right now. Please type your answers.
            </Text>
          )}
        </View>
      )}
    </View>
  );
}
