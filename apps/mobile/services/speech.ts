import * as Speech from 'expo-speech';
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';

import {
  type CaptureFailure,
  SpeechRecognitionError,
  type SpeechRecognizer,
  type SpeechSynthesizer,
  type SurveyLanguage,
} from '@smartsense/questionnaire';

/**
 * The assistant's voice, using the device's own text-to-speech (no network, no key).
 * Kannada output depends on a Kannada voice being installed on the phone.
 */
export const deviceSpeech: SpeechSynthesizer = {
  speak: (text, language) =>
    new Promise((resolve) => {
      Speech.speak(text, {
        language,
        onDone: () => resolve(),
        onStopped: () => resolve(),
        onError: () => resolve(),
      });
    }),
  stop: () => {
    void Speech.stop();
  },
};

/** True when the phone has the offline speech pack for `language`, so audio can stay on the device. */
async function isInstalledOnDevice(language: SurveyLanguage): Promise<boolean> {
  try {
    if (!ExpoSpeechRecognitionModule.supportsOnDeviceRecognition()) return false;
    const { installedLocales } = await ExpoSpeechRecognitionModule.getSupportedLocales({});
    return installedLocales.some((locale) => locale.toLowerCase() === language.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Recognizer error codes (expo-speech-recognition, after the Web Speech API) by failure
 * kind. `null` means "nothing was heard". Unknown codes are `stt_failure`.
 */
const failureByCode: Readonly<Record<string, CaptureFailure | null>> = {
  'no-speech': null,
  'speech-timeout': null,
  aborted: null,
  nomatch: 'empty_transcript',
  'not-allowed': 'permission_denied',
  'service-not-allowed': 'permission_denied',
  network: 'network',
  'language-not-supported': 'language_unsupported',
  'audio-capture': 'stt_failure',
  busy: 'stt_failure',
  client: 'stt_failure',
};

/** Classifies a recognizer error code. Exported for tests. */
export function classifyRecognizerError(code: string): CaptureFailure | null {
  return code in failureByCode ? (failureByCode[code] ?? null) : 'stt_failure';
}

/**
 * Speech-to-text with the phone's built-in recognizer (English `en-IN`, Kannada `kn-IN`).
 * No backend or API key. When the offline pack for the language is installed, recognition
 * is forced on-device; otherwise the phone's recognizer may send audio to its provider
 * (Google on most Android phones). No audio is recorded or stored by the app.
 * Needs a development build: it is a native module and does not run in Expo Go.
 */
export const deviceRecognizer: SpeechRecognizer = {
  async isAvailable() {
    try {
      return ExpoSpeechRecognitionModule.isRecognitionAvailable();
    } catch {
      return false;
    }
  },

  async listen(language) {
    const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!permission.granted) throw new SpeechRecognitionError('permission_denied');
    const onDevice = await isInstalledOnDevice(language);

    return new Promise<string | null>((resolve, reject) => {
      /** `null` until a result arrives; `''` when results came back with no words. */
      let transcript: string | null = null;
      const subscriptions = [
        ExpoSpeechRecognitionModule.addListener('result', (event) => {
          const best = event.results[0]?.transcript.trim() ?? '';
          if (best !== '' || transcript === null) transcript = best;
        }),
        ExpoSpeechRecognitionModule.addListener('error', (event) => {
          finish();
          const failure = classifyRecognizerError(event.error);
          if (failure === null) resolve(transcript);
          else if (failure === 'empty_transcript') resolve('');
          else reject(new SpeechRecognitionError(failure, event.error));
        }),
        ExpoSpeechRecognitionModule.addListener('end', () => {
          finish();
          resolve(transcript);
        }),
      ];
      const finish = () => subscriptions.forEach((subscription) => subscription.remove());

      ExpoSpeechRecognitionModule.start({
        lang: language,
        interimResults: false,
        continuous: false,
        maxAlternatives: 1,
        requiresOnDeviceRecognition: onDevice,
        addsPunctuation: false,
      });
    });
  },

  stop() {
    ExpoSpeechRecognitionModule.stop();
  },
};
