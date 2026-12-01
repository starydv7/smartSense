import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import {
  buildPayload,
  ConversationalSurvey,
  type JsonValue,
  QuestionnaireServicesProvider,
  type ResponseAnswers,
  toRecords,
} from '@smartsense/questionnaire';
import { Button, Screen, Text, useTheme } from '@smartsense/ui';

import { photoServices } from '@/services/photos';
import { chwContext } from '@/services/questionnaires';
import { deviceRecognizer, deviceSpeech } from '@/services/speech';

const empty: ResponseAnswers = { shared: {}, instances: [] };

/**
 * The conversational CHW survey, in memory only: nothing is written to the database
 * or sent anywhere. When all answers are confirmed, the extracted fields are shown
 * with their DB keys so their accuracy can be checked. Storage and submission (with
 * `asha_id` from the host app) are added later.
 */
export default function SurveyScreen() {
  const [records, setRecords] = useState<Record<string, JsonValue>[] | null>(null);
  const [round, setRound] = useState(0);

  const onComplete = async (answers: ResponseAnswers) => {
    const payload = await buildPayload(chwContext.definition, answers, {
      ...(chwContext.catalogs === undefined ? {} : { catalogs: chwContext.catalogs }),
      // Photos are not encoded for the preview.
      readPhoto: async () => '[photo attached]',
    });
    setRecords(toRecords(chwContext.definition, payload));
  };

  return (
    <Screen avoidKeyboard edges={['bottom', 'left', 'right']}>
      {records === null ? (
        <QuestionnaireServicesProvider photo={photoServices}>
          <ConversationalSurvey
            key={round}
            context={chwContext}
            initialAnswers={empty}
            onComplete={onComplete}
            recognizer={deviceRecognizer}
            synthesizer={deviceSpeech}
            handsFree
          />
        </QuestionnaireServicesProvider>
      ) : (
        <ExtractedData
          records={records}
          onRestart={() => {
            setRecords(null);
            setRound((n) => n + 1);
          }}
        />
      )}
    </Screen>
  );
}

/** Extracted fields per person, exactly as they would be submitted (without `asha_id`). */
function ExtractedData({
  records,
  onRestart,
}: {
  readonly records: readonly Record<string, JsonValue>[];
  readonly onRestart: () => void;
}) {
  const { colors, spacing, radius, sizes } = useTheme();
  return (
    <ScrollView contentContainerStyle={{ gap: spacing.lg }}>
      <Text variant="heading">Extracted data</Text>
      <Text color="textSecondary">
        Not saved. These are the fields and values taken from the conversation.
      </Text>
      {records.map((record, index) => (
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
        </View>
      ))}
      <Button title="Start a new survey" onPress={onRestart} fullWidth />
    </ScrollView>
  );
}
