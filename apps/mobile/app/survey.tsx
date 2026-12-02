import { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';

import type { Autosave } from '@smartsense/database';
import {
  ConversationalSurvey,
  createDraftAutosave,
  type DraftSnapshot,
  type JsonValue,
  type OutboxItem,
  QuestionnaireServicesProvider,
  type ResponseAnswers,
  type SubmissionOutcome,
} from '@smartsense/questionnaire';
import { Button, Screen, Text, useTheme } from '@smartsense/ui';

import { checkSurveyRowsContract } from '@/questionnaires/chw/contract';
import { chwQuestionnaire } from '@/questionnaires/chw/definition';
import { logger } from '@/services/logger';
import { photoServices } from '@/services/photos';
import { chwContext, questionnaireStore } from '@/services/questionnaires';
import { deviceRecognizer, deviceSpeech } from '@/services/speech';
import { completeSurvey, syncTransport } from '@/services/sync';

type Loaded = {
  /** `null` when the database is unavailable and the user chose to continue without saving. */
  readonly responseId: string | null;
  readonly answers: ResponseAnswers;
  readonly conversation: unknown;
};

type ScreenState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'error' }
  | ({ readonly kind: 'survey' } & Loaded)
  | {
      readonly kind: 'done';
      readonly item: OutboxItem | null;
      readonly outcome: SubmissionOutcome;
    };

const empty: ResponseAnswers = { shared: {}, instances: [] };

/** Opens the most recent CHW draft of the current version, or creates a new one. */
async function openDraft(): Promise<Loaded> {
  const latest = await questionnaireStore.findLatestDraft(chwQuestionnaire.id);
  // Drafts of an older questionnaire version are kept but not resumed with this one.
  if (latest !== null && latest.questionnaireVersion === chwQuestionnaire.version) {
    return {
      responseId: latest.id,
      answers: latest.answers,
      conversation: await questionnaireStore.getConversation(latest.id),
    };
  }
  const created = await questionnaireStore.createDraft(chwQuestionnaire, empty);
  return { responseId: created.id, answers: created.answers, conversation: null };
}

/**
 * The conversational CHW survey. Every confirmed answer and the conversation position
 * are saved on the phone straight away, so the survey resumes at the same question
 * after the app is closed. Completing it validates the answers and queues the records
 * in the outbox for sending.
 */
export default function SurveyScreen() {
  const [screen, setScreen] = useState<ScreenState>({ kind: 'loading' });
  const [saveProblem, setSaveProblem] = useState(false);
  const autosave = useRef<Autosave<DraftSnapshot> | null>(null);

  const fetchDraft = () =>
    openDraft()
      .then((loaded): ScreenState => ({ kind: 'survey', ...loaded }))
      .catch((error: unknown): ScreenState => {
        logger.error('Could not open the survey draft', {
          error: error instanceof Error ? error.name : 'unknown',
        });
        return { kind: 'error' };
      });

  useEffect(() => {
    let active = true;
    void fetchDraft().then((next) => {
      if (active) setScreen(next);
    });
    return () => {
      active = false;
    };
  }, []);

  const load = () => {
    setScreen({ kind: 'loading' });
    void fetchDraft().then(setScreen);
  };

  const responseId = screen.kind === 'survey' ? screen.responseId : null;
  useEffect(() => {
    if (responseId === null) return undefined;
    const saver = createDraftAutosave(questionnaireStore, responseId, {
      // Confirmed answers are written at once, not after a typing delay.
      delayMs: 0,
      onError: () => setSaveProblem(true),
    });
    const unsubscribe = saver.subscribe((state) => {
      if (state.status === 'saved') setSaveProblem(false);
    });
    autosave.current = saver;
    return () => {
      unsubscribe();
      void saver.flush().finally(() => saver.dispose());
      autosave.current = null;
    };
  }, [responseId]);

  if (screen.kind === 'loading') {
    return (
      <Screen>
        <Text>Opening the survey…</Text>
      </Screen>
    );
  }

  if (screen.kind === 'error') {
    return (
      <Screen>
        <View style={{ gap: 12 }}>
          <Text variant="heading">The saved surveys could not be opened</Text>
          <Text color="textSecondary">
            Nothing has been deleted. You can try again, or continue without saving; answers given
            without saving are lost if the app is closed.
          </Text>
          <Button title="Try again" onPress={load} fullWidth />
          <Button
            title="Continue without saving"
            variant="secondary"
            fullWidth
            onPress={() =>
              setScreen({ kind: 'survey', responseId: null, answers: empty, conversation: null })
            }
          />
        </View>
      </Screen>
    );
  }

  if (screen.kind === 'done') {
    return (
      <Screen>
        <ExtractedData item={screen.item} outcome={screen.outcome} onRestart={load} />
      </Screen>
    );
  }

  const onComplete = async (answers: ResponseAnswers): Promise<SubmissionOutcome> => {
    if (screen.responseId === null) {
      throw new Error('This survey is not saved on the phone, so it cannot be completed.');
    }
    const flushed = await autosave.current?.flush();
    if (flushed?.status === 'error') throw flushed.error ?? new Error('Saving failed');
    const { item, outcome } = await completeSurvey(screen.responseId, answers);
    // Show the result after the conversation's own confirmation message.
    setTimeout(() => setScreen({ kind: 'done', item, outcome }), 0);
    return outcome;
  };

  return (
    <Screen avoidKeyboard edges={['bottom', 'left', 'right']}>
      {screen.responseId === null ? (
        <Text color="danger" accessibilityRole="alert">
          Not saving: answers are kept only while the app is open.
        </Text>
      ) : saveProblem ? (
        <Text color="danger" accessibilityRole="alert">
          The last answer is not saved on the phone yet. It is kept and will be saved again.
        </Text>
      ) : null}
      <QuestionnaireServicesProvider photo={photoServices}>
        <ConversationalSurvey
          key={screen.responseId ?? 'unsaved'}
          context={chwContext}
          initialAnswers={screen.answers}
          savedConversation={screen.conversation}
          onAnswersChange={(snapshot) => autosave.current?.update(snapshot)}
          onComplete={onComplete}
          recognizer={deviceRecognizer}
          synthesizer={deviceSpeech}
          handsFree
        />
      </QuestionnaireServicesProvider>
    </Screen>
  );
}

const statusText: Record<OutboxItem['status'], string> = {
  pending: 'Waiting to be sent',
  sending: 'Sending',
  synced: 'Sent',
  failed: 'Sending failed; it will be retried',
  auth_required: 'Waiting for login',
  rejected: 'Refused by the server; needs checking',
};

/** The records queued for sending, exactly as they would be sent, with the fields the current API drops. */
function ExtractedData({
  item,
  outcome,
  onRestart,
}: {
  readonly item: OutboxItem | null;
  readonly outcome: SubmissionOutcome;
  readonly onRestart: () => void;
}) {
  const { colors, spacing, radius, sizes } = useTheme();
  const records: readonly Record<string, JsonValue>[] = item?.records ?? [];
  return (
    <ScrollView contentContainerStyle={{ gap: spacing.lg }}>
      <Text variant="heading">Survey completed</Text>
      <Text testID="sync-status">
        {item === null ? outcome : `${statusText[item.status]} (${records.length} record(s))`}
      </Text>
      {syncTransport === null ? (
        <Text color="textSecondary">
          No server is configured in this build, so the survey stays saved on this phone.
        </Text>
      ) : null}
      {records.map((record, index) => {
        const { dropped } = checkSurveyRowsContract(record);
        return (
          <View
            key={index}
            testID={`extracted-record-${index}`}
            style={{
              gap: spacing.xs,
              padding: spacing.lg,
              borderRadius: radius.lg,
              borderWidth: sizes.borderWidth,
              borderColor: colors.border,
            }}
          >
            <Text variant="label">{records.length > 1 ? `Record ${index + 1}` : 'Record'}</Text>
            {Object.entries(record).map(([key, value]) => (
              <Text key={key} variant="caption">
                {`${key}: ${JSON.stringify(value)}`}
              </Text>
            ))}
            {dropped.length === 0 ? null : (
              <Text variant="caption" color="danger">
                {`Not stored by the current survey_rows API: ${dropped.join(', ')}`}
              </Text>
            )}
          </View>
        );
      })}
      {(item?.attachments.length ?? 0) > 0 ? (
        <Text variant="caption" color="textSecondary">
          {`${item?.attachments.length ?? 0} photo(s) are kept on the phone and uploaded with the records.`}
        </Text>
      ) : null}
      <Button title="Start a new survey" onPress={onRestart} fullWidth />
    </ScrollView>
  );
}
