import type { Question } from './definition';

/**
 * Failures while capturing speech. Each has its own handling; none of them changes an
 * answer.
 * - `permission_denied`: the microphone permission was refused.
 * - `no_speech`: the recognizer heard nothing.
 * - `empty_transcript`: speech was detected but produced no text.
 * - `stt_failure`: the recognizer failed for another reason.
 * - `network`: the recognizer needed the network and it was unavailable.
 * - `language_unsupported`: the phone cannot recognise the selected language (e.g. Kannada).
 */
export type CaptureFailure =
  | 'permission_denied'
  | 'no_speech'
  | 'empty_transcript'
  | 'stt_failure'
  | 'network'
  | 'language_unsupported';

/**
 * - `not_understood`: there is text, but it gives no usable value (e.g. no number in it).
 * - `no_match`: the text matches no approved option.
 * - `ambiguous`: the text matches several approved options.
 * - `invalid_answer`: the value breaks a questionnaire rule (range, length, pattern...).
 */
export type AnswerFailure = 'not_understood' | 'no_match' | 'ambiguous' | 'invalid_answer';

export type FailureKind = CaptureFailure | AnswerFailure;

/**
 * What the user is offered next:
 * - `retry_voice`: ask again by voice.
 * - `open_selector`: show the question's full approved option list.
 * - `manual_input`: use the keyboard or the on-screen control. Voice stays available.
 * - `switch_language`: the other recognition language, or typing.
 */
export type RecoveryAction = 'retry_voice' | 'open_selector' | 'manual_input' | 'switch_language';

/** Retry limits per kind of failure. Counters are per question and reset when it changes. */
export interface RetryPolicy {
  /** Consecutive speech-capture failures before manual input is offered. */
  readonly maxCaptureFailures: number;
  /** Answers with no usable value (text and number questions) before manual input is offered. */
  readonly maxUnderstandingFailures: number;
  /** Rule violations before manual input is offered. */
  readonly maxValidationFailures: number;
}

export const DEFAULT_RETRY_POLICY: RetryPolicy = Object.freeze({
  maxCaptureFailures: 2,
  maxUnderstandingFailures: 2,
  maxValidationFailures: 3,
});

/** Failure counters for the current question. */
export interface Attempts {
  readonly capture: number;
  readonly understanding: number;
  readonly validation: number;
}

export const NO_ATTEMPTS: Attempts = Object.freeze({ capture: 0, understanding: 0, validation: 0 });

/** True for questions answered by picking from approved options. */
export function hasSelector(question: Question): boolean {
  return (
    question.type === 'yes_no' ||
    question.type === 'single_choice' ||
    question.type === 'multi_choice' ||
    (question.type === 'number' && question.display === 'list')
  );
}

/** The manual fallback for a question: its full option list, or else manual input. */
export function manualFallback(question: Question): RecoveryAction {
  return hasSelector(question) ? 'open_selector' : 'manual_input';
}

export interface RecoveryDecision {
  readonly attempts: Attempts;
  readonly action: RecoveryAction;
}

/**
 * Decides how to recover from one failure on `question`, and returns the updated counters.
 * - Permission denied: manual input at once (asking again would fail again).
 * - Unsupported language: switch language or type, at once.
 * - Other capture failures: retry by voice until `maxCaptureFailures` in a row.
 * - No match or ambiguous: the full approved list at once; nothing is guessed.
 * - Not understood: retry until `maxUnderstandingFailures`.
 * - Invalid answer: the rule is shown; manual input after `maxValidationFailures`.
 *   Choice questions open the list at once, since a list pick is the only valid answer.
 */
export function decideRecovery(
  question: Question,
  failure: FailureKind,
  attempts: Attempts,
  policy: RetryPolicy = DEFAULT_RETRY_POLICY,
): RecoveryDecision {
  const manual = manualFallback(question);
  switch (failure) {
    case 'permission_denied':
      return { attempts: { ...attempts, capture: attempts.capture + 1 }, action: manual };
    case 'language_unsupported':
      return {
        attempts: { ...attempts, capture: attempts.capture + 1 },
        action: 'switch_language',
      };
    case 'no_speech':
    case 'empty_transcript':
    case 'stt_failure':
    case 'network': {
      const capture = attempts.capture + 1;
      return {
        attempts: { ...attempts, capture },
        action: capture >= policy.maxCaptureFailures ? manual : 'retry_voice',
      };
    }
    case 'no_match':
    case 'ambiguous':
      return {
        attempts: { ...attempts, understanding: attempts.understanding + 1 },
        action: manual,
      };
    case 'not_understood': {
      const understanding = attempts.understanding + 1;
      return {
        attempts: { ...attempts, understanding },
        action: understanding >= policy.maxUnderstandingFailures ? manual : 'retry_voice',
      };
    }
    case 'invalid_answer': {
      const validation = attempts.validation + 1;
      return {
        attempts: { ...attempts, validation },
        action:
          hasSelector(question) || validation >= policy.maxValidationFailures
            ? manual
            : 'retry_voice',
      };
    }
  }
}

/** Message for a capture failure. Never contains what the user said. */
export function captureFailureMessage(failure: CaptureFailure, action: RecoveryAction): string {
  const next =
    action === 'retry_voice'
      ? 'Please say the answer again.'
      : action === 'open_selector'
        ? 'Please choose the answer from the list below. You can still tap "Speak" to try again.'
        : action === 'switch_language'
          ? 'Switch the voice language, or type the answer.'
          : 'Please type the answer or use the control below. You can still tap "Speak" to try again.';
  switch (failure) {
    case 'permission_denied':
      return `Microphone permission was not given. ${next}`;
    case 'no_speech':
      return `I did not hear anything. ${next}`;
    case 'empty_transcript':
      return `I heard something but could not make out any words. ${next}`;
    case 'network':
      return `Speech recognition needs the internet for this language and there is no connection. ${next}`;
    case 'language_unsupported':
      return `This phone cannot recognise speech in this language. ${next}`;
    case 'stt_failure':
      return `Voice input failed. ${next}`;
  }
}
