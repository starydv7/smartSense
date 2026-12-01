/** BCP-47 tags for the survey's two languages. */
export type SurveyLanguage = 'en-IN' | 'kn-IN';

/**
 * Speech-to-text boundary. Implementations wrap a recognizer (on-device or a backend);
 * the survey works without one using typed input. Audio is never stored by the survey.
 */
export interface SpeechRecognizer {
  /** False when no recognizer, permission or language support is available. */
  isAvailable(language: SurveyLanguage): Promise<boolean>;
  /** Listens until the user stops speaking and returns the text, or `null` if nothing was heard. */
  listen(language: SurveyLanguage): Promise<string | null>;
  /** Ends listening early. */
  stop(): void;
}

/** Text-to-speech boundary for the assistant's voice. */
export interface SpeechSynthesizer {
  speak(text: string, language: SurveyLanguage): Promise<void>;
  stop(): void;
}
