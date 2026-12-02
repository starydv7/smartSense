import type { CaptureFailure } from './recovery';

/** BCP-47 tags for the survey's two languages. */
export type SurveyLanguage = 'en-IN' | 'kn-IN';

/**
 * Speech-to-text boundary. Implementations wrap a recognizer (on-device or a backend);
 * the survey works without one using typed input. Audio is never stored by the survey.
 */
export interface SpeechRecognizer {
  /** False when no recognizer, permission or language support is available. */
  isAvailable(language: SurveyLanguage): Promise<boolean>;
  /**
   * Listens until the user stops speaking and returns the text: `null` when nothing was
   * heard, `''` when speech was detected but gave no words. Throw a
   * {@link SpeechRecognitionError} for other failures so they are handled by kind.
   */
  listen(language: SurveyLanguage): Promise<string | null>;
  /** Ends listening early. */
  stop(): void;
}

/** A classified speech-capture failure. Other errors are treated as `stt_failure`. */
export class SpeechRecognitionError extends Error {
  readonly failure: CaptureFailure;

  constructor(failure: CaptureFailure, message: string = failure) {
    super(message);
    this.name = 'SpeechRecognitionError';
    this.failure = failure;
  }
}

/** The failure kind of anything a recognizer threw. */
export function captureFailureOf(error: unknown): CaptureFailure {
  return error instanceof SpeechRecognitionError ? error.failure : 'stt_failure';
}

/** Text-to-speech boundary for the assistant's voice. */
export interface SpeechSynthesizer {
  speak(text: string, language: SurveyLanguage): Promise<void>;
  stop(): void;
}
