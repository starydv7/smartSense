import * as Speech from 'expo-speech';
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';

import { AppError } from '@smartsense/core';
import type {
  SpeechRecognizer,
  SpeechSynthesizer,
  SurveyLanguage,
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

const quietErrors = new Set(['no-speech', 'speech-timeout', 'aborted', 'nomatch']);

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
    if (!permission.granted) {
      throw new AppError(
        'PERMISSION_DENIED',
        'Microphone permission was not given. Please type the answer instead.',
      );
    }
    const onDevice = await isInstalledOnDevice(language);

    return new Promise<string | null>((resolve, reject) => {
      let transcript: string | null = null;
      const subscriptions = [
        ExpoSpeechRecognitionModule.addListener('result', (event) => {
          const best = event.results[0]?.transcript.trim();
          if (best !== undefined && best !== '') transcript = best;
        }),
        ExpoSpeechRecognitionModule.addListener('error', (event) => {
          finish();
          if (quietErrors.has(event.error)) resolve(null);
          else if (event.error === 'language-not-supported') {
            reject(
              new AppError(
                'UNSUPPORTED',
                'This phone cannot recognise speech in this language. Try the other language or type the answer.',
              ),
            );
          } else
            reject(
              new AppError('UNKNOWN', 'Voice input failed. Please try again or type the answer.'),
            );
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
