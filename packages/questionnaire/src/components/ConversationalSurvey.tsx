import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, type ScrollViewInstance, View } from 'react-native';

import { Button, Text, TextField, useTheme } from '@smartsense/ui';

import { isEmptyAnswer } from '../answers';
import {
  type AnswerUnderstanding,
  closeSelector,
  type ConversationContext,
  type ConversationState,
  type ConversationStep,
  currentQuestion,
  type Cursor,
  goTo,
  listSteps,
  openSelector,
  propose,
  recordCaptureFailure,
  removePerson,
  respond,
  restoreConversation,
  ruleBasedUnderstanding,
  runCommand,
  saveConversation,
} from '../conversation';
import { indexQuestions, type ResponseAnswers } from '../definition';
import {
  checkPath,
  restingPhase,
  sessionStartPhases,
  stepPhases,
  type StepInput,
  type SubmissionOutcome,
  type SurveyPhase,
  transition,
} from '../phase';
import { eventReply, questionPrompt, shouldAsk } from '../prompts';
import { hasSelector } from '../recovery';
import {
  captureFailureOf,
  type SpeechRecognizer,
  type SpeechSynthesizer,
  type SurveyLanguage,
} from '../speech';
import type { DraftSnapshot } from '../storage';
import { validateQuestionnaire } from '../validation';
import { QuestionField } from './QuestionField';
import { SurveyReview } from './SurveyReview';

export interface ConversationalSurveyProps {
  readonly context: ConversationContext;
  /** Confirmed answers to resume from (empty for a new survey). */
  readonly initialAnswers: ResponseAnswers;
  /** Saved conversation position (`DraftSnapshot.conversation`) to resume at the same point. */
  readonly savedConversation?: unknown;
  /**
   * Called after every confirmed change and every change of position or fallback state;
   * persist it (e.g. `ResponseStore.saveDraft`). Unconfirmed answers are never included.
   */
  readonly onAnswersChange?: (snapshot: DraftSnapshot) => void;
  /**
   * Completes the survey. Called only when every applicable answer is valid. Return the
   * outcome (`pending_sync` when queued for sending); nothing returned means `pending_sync`.
   * Throwing keeps every answer and lets the user try again.
   */
  readonly onComplete: (
    answers: ResponseAnswers,
  ) => Promise<SubmissionOutcome | void> | SubmissionOutcome | void;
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
   * by voice without tapping. Stops when the retry policy offers manual input; "Speak"
   * restarts it.
   */
  readonly handsFree?: boolean;
  /** Notified of every phase change (see `SURVEY_PHASES`). */
  readonly onPhaseChange?: (phase: SurveyPhase) => void;
  /** Called if the UI ever attempts a phase change the state machine forbids (a bug). */
  readonly onPhaseError?: (error: unknown) => void;
}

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

const outcomeMessage: Record<SubmissionOutcome, string> = {
  submitted: 'The survey has been sent.',
  pending_sync: 'The survey is saved on this phone and will be sent when syncing is possible.',
  sync_failed:
    'The survey is saved on this phone, but sending failed. It will be retried; nothing is lost.',
};

/**
 * The conversational survey: the assistant asks each applicable question, understands
 * spoken or typed answers, reads them back for confirmation, and fills in the
 * structured answers as it goes. When an answer cannot be matched, the question's full
 * approved option list opens automatically. It ends with an in-conversation review of
 * the whole form and a final confirmation.
 */
export function ConversationalSurvey({
  context,
  initialAnswers,
  savedConversation,
  onAnswersChange,
  onComplete,
  completeLabel = 'Confirm all answers',
  understanding = ruleBasedUnderstanding,
  recognizer,
  synthesizer,
  handsFree = false,
  onPhaseChange,
  onPhaseError,
}: ConversationalSurveyProps) {
  const { colors, spacing, radius } = useTheme();
  const [initial] = useState<ConversationState>(() =>
    restoreConversation(context, initialAnswers, savedConversation),
  );
  const [state, setState] = useState<ConversationState>(initial);
  const [messages, setMessages] = useState<readonly Message[]>(() => {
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
      { id: 1, role: 'assistant', text: questionPrompt(context, initial) },
    ];
  });
  const [draft, setDraft] = useState('');
  const [activity, setActivity] = useState<Activity>('idle');
  const [phase, setPhase] = useState<SurveyPhase>(
    () => sessionStartPhases(context, initial).at(-1) as SurveyPhase,
  );
  const [language, setLanguage] = useState<SurveyLanguage>('en-IN');
  const [voiceAvailable, setVoiceAvailable] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [handsFreeOn, setHandsFreeOn] = useState(handsFree);
  const stateRef = useRef(state);
  const phaseRef = useRef(phase);
  const nextId = useRef(2);
  const scroll = useRef<ScrollViewInstance>(null);
  /** Latest values for callbacks that run after speech finishes. */
  const live = useRef<{
    handsFree: boolean;
    voice: boolean;
    /** Set when the retry policy says to stop listening automatically. */
    autoStopped: boolean;
    listen: () => Promise<void>;
  }>({
    handsFree: handsFreeOn,
    voice: voiceAvailable,
    autoStopped: false,
    listen: async () => undefined,
  });

  /** Moves through `path`, checking every hop. Leading phases already passed are skipped. */
  const enter = (path: readonly SurveyPhase[]) => {
    const current = phaseRef.current;
    const at = path.indexOf(current);
    let next = current;
    try {
      for (const target of at === -1 ? path : path.slice(at + 1)) next = transition(next, target);
    } catch (error) {
      onPhaseError?.(error);
      next = path.at(-1) ?? restingPhase(context, stateRef.current);
    }
    if (next !== current) {
      phaseRef.current = next;
      setPhase(next);
      onPhaseChange?.(next);
    }
  };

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
    if (!current.handsFree || !current.voice || current.autoStopped) return;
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

  /** Persists confirmed answers and the conversation position whenever either changes. */
  const persist = (before: ConversationState, after: ConversationState) => {
    const changed =
      after.response !== before.response ||
      after.cursor !== before.cursor ||
      after.fallback !== before.fallback ||
      after.partial !== before.partial ||
      after.skipped !== before.skipped ||
      after.attempts !== before.attempts ||
      after.paused !== before.paused;
    if (!changed) return;
    onAnswersChange?.({
      answers: after.response,
      position: positionOf(context, after.cursor),
      conversation: saveConversation(after),
    });
  };

  const apply = (step: ConversationStep, input: StepInput, heard?: string) => {
    const before = stateRef.current;
    stateRef.current = step.state;
    setState(step.state);
    persist(before, step.state);
    try {
      enter(stepPhases(context, before, step, input));
    } catch (error) {
      onPhaseError?.(error);
    }
    const { event } = step;
    if (event.kind === 'capture_failed') {
      // Stop automatic listening unless the policy says to try voice again.
      live.current.autoStopped = event.action !== 'retry_voice';
    } else if (input !== 'speech') {
      live.current.autoStopped = false;
    }
    if (
      heard !== undefined &&
      step.state.fallback?.mode === 'manual' &&
      step.state.fallback.transcript !== null
    ) {
      // Offer what was heard for correction instead of asking for new speech.
      setDraft(step.state.fallback.transcript);
    }
    const replies: string[] = [];
    const reply = eventReply(event);
    if (reply !== null) replies.push(reply);
    if (shouldAsk(event)) replies.push(questionPrompt(context, step.state, event));
    add('assistant', replies);
  };

  const handleUtterance = async (text: string, input: 'speech' | 'text') => {
    const trimmed = text.trim();
    if (trimmed === '') return;
    add('user', [trimmed]);
    setActivity('processing');
    enter(input === 'speech' ? ['TRANSCRIBING', 'NORMALIZING'] : ['NORMALIZING']);
    try {
      apply(
        await respond(context, stateRef.current, trimmed, understanding),
        input,
        input === 'speech' ? trimmed : undefined,
      );
    } finally {
      setActivity((current) => (current === 'processing' ? 'idle' : current));
    }
  };

  const listen = async () => {
    if (recognizer === undefined) return;
    synthesizer?.stop();
    setActivity('listening');
    enter(['CAPTURING_AUDIO']);
    try {
      const heard = await recognizer.listen(language);
      setActivity('idle');
      if (heard === null || heard.trim() === '') {
        apply(
          recordCaptureFailure(
            context,
            stateRef.current,
            heard === null ? 'no_speech' : 'empty_transcript',
          ),
          'speech',
        );
      } else {
        await handleUtterance(heard, 'speech');
      }
    } catch (error) {
      setActivity('idle');
      apply(recordCaptureFailure(context, stateRef.current, captureFailureOf(error)), 'speech');
    }
  };

  useEffect(() => {
    live.current.handsFree = handsFreeOn;
    live.current.voice = voiceAvailable;
    live.current.listen = listen;
  });

  const correct = (cursor: Cursor) => {
    const before = stateRef.current;
    const next = goTo(before, cursor);
    stateRef.current = next;
    setState(next);
    persist(before, next);
    enter(checkPath(['FINAL_REVIEW', 'QUESTION_PRESENTED', restingPhase(context, next)]));
    add('assistant', [`Let's correct that. ${questionPrompt(context, next)}`]);
  };

  const save = async () => {
    setActivity('saving');
    setSaveError(null);
    enter(['READY_TO_SUBMIT', 'SUBMITTING']);
    try {
      const outcome = (await onComplete(stateRef.current.response)) ?? 'pending_sync';
      enter([
        outcome === 'submitted'
          ? 'SUBMITTED'
          : outcome === 'sync_failed'
            ? 'SYNC_FAILED'
            : 'PENDING_SYNC',
      ]);
      setSaved(true);
      add('assistant', ['All answers are confirmed. Thank you!', outcomeMessage[outcome]]);
    } catch {
      enter(['READY_TO_SUBMIT']);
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
  /** A choice question whose list is not loaded yet: answered as free text in the chat box. */
  const noList =
    asked !== null &&
    hasSelector(asked.question) &&
    asked.question.type !== 'yes_no' &&
    asked.question.type !== 'number' &&
    asked.options.length === 0;
  const selectorOpen =
    asked !== null && !noList && state.fallback?.mode === 'selector' && !state.paused;
  const fieldValue =
    state.pending?.value ??
    (state.partial !== null && state.partial.length > 0 ? state.partial : asked?.answer);

  return (
    <View style={{ flex: 1, gap: spacing.md }}>
      <View style={{ gap: spacing.xxs }}>
        <Text variant="heading">SmartSense assistant</Text>
        <Text variant="caption" color="textSecondary" testID="survey-progress">
          {`${answeredSteps} of ${steps.length} applicable questions answered`}
          {asked === null ? '' : ` · ${asked.question.id} · ${asked.section.title}`}
        </Text>
        <Text variant="caption" color="textSecondary" testID="survey-phase">
          {phase}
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
            <SurveyReview
              context={context}
              answers={state.response}
              onCorrect={correct}
              onRemove={(instanceId) =>
                apply(removePerson(context, stateRef.current, instanceId), 'control')
              }
            />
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
        ) : selectorOpen ? (
          <View testID="fallback-selector" style={{ gap: spacing.sm }}>
            <Text variant="label">Choose from the full list</Text>
            {state.fallback?.transcript == null ? null : (
              <Text variant="caption" color="textSecondary">
                {`Heard: "${state.fallback.transcript}"`}
              </Text>
            )}
            <QuestionField
              question={asked.question}
              value={fieldValue}
              options={asked.options}
              {...(context.definition.yesNoLabels === undefined
                ? {}
                : { yesNoLabels: context.definition.yesNoLabels })}
              disabled={busy}
              expanded
              onChange={(value) => apply(propose(context, stateRef.current, value), 'pick')}
            />
            <Button
              title="Close list"
              variant="ghost"
              disabled={busy}
              onPress={() => apply(closeSelector(stateRef.current), 'control')}
            />
          </View>
        ) : noList ? (
          <Text variant="caption" color="textSecondary" testID="free-text-choice">
            No list is loaded for this question yet. Say or type the answer; it is saved as said.
          </Text>
        ) : inlineTypes.has(asked.question.type) && !state.paused ? (
          <View style={{ gap: spacing.sm }}>
            <QuestionField
              question={asked.question}
              value={fieldValue}
              options={asked.options}
              {...(context.definition.yesNoLabels === undefined
                ? {}
                : { yesNoLabels: context.definition.yesNoLabels })}
              disabled={busy}
              onChange={(value) => apply(propose(context, stateRef.current, value), 'pick')}
            />
            {hasSelector(asked.question) && asked.question.type !== 'yes_no' ? (
              <Button
                title="Show all options"
                variant="ghost"
                disabled={busy}
                onPress={() => apply(openSelector(context, stateRef.current), 'control')}
              />
            ) : null}
          </View>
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
                onPress={() => apply(runCommand(context, stateRef.current, 'confirm'), 'control')}
                disabled={busy}
              />
              <Button
                title="Change answer"
                variant="secondary"
                onPress={() => apply(runCommand(context, stateRef.current, 'change'), 'control')}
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
                  void handleUtterance(text, 'text');
                }}
              />
            </View>
            <Button
              title="Send"
              disabled={busy || draft.trim() === ''}
              onPress={() => {
                const text = draft;
                setDraft('');
                void handleUtterance(text, 'text');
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
                    // Voice stays possible after any fallback.
                    live.current.autoStopped = false;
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
                  live.current.autoStopped = false;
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
              onPress={() => apply(runCommand(context, stateRef.current, 'repeat'), 'control')}
            />
            <Button
              title="Go back"
              variant="ghost"
              disabled={busy || state.history.length === 0}
              onPress={() => apply(runCommand(context, stateRef.current, 'back'), 'control')}
            />
            {asked.question.required === true ? null : (
              <Button
                title="Skip"
                variant="ghost"
                disabled={busy}
                onPress={() => apply(runCommand(context, stateRef.current, 'skip'), 'control')}
              />
            )}
            <Button
              title={state.paused ? 'Resume' : 'Pause'}
              variant="ghost"
              onPress={() =>
                apply(
                  runCommand(context, stateRef.current, state.paused ? 'resume' : 'stop'),
                  'control',
                )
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
