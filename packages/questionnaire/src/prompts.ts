import { instanceTitle } from './answers';
import {
  type ConversationContext,
  type ConversationEvent,
  type ConversationState,
  currentQuestion,
  surplusInstances,
} from './conversation';
import { DEFAULT_YES_NO_LABELS, displayLabel } from './definition';
import type { RecoveryAction } from './recovery';

/** Choice lists up to this size are read out in full. */
const maxSpokenOptions = 8;

/**
 * The assistant's question for the current step. The question text is always the
 * definition's own label, so every prompt stays traceable to the questionnaire; only
 * short connecting phrases and answer hints are added.
 */
export function questionPrompt(
  context: ConversationContext,
  state: ConversationState,
  previous?: ConversationEvent,
): string {
  const asked = currentQuestion(context, state);
  if (asked === null) {
    if (surplusInstances(context, state.response).length > 0) {
      return 'There are more household member records than the household answers allow. Please remove the extra record(s) below, or change the answer.';
    }
    return 'That was the last question. All applicable answers are filled in. Please review the form below and confirm.';
  }
  const { question, instanceId } = asked;
  const parts: string[] = [];

  const lastAsked = state.history.at(-1);
  if (instanceId !== null && lastAsked?.instanceId !== instanceId) {
    parts.push(
      `Now let's talk about ${instanceTitle(context.definition, state.response, instanceId)}.`,
    );
  } else if (previous?.kind === 'confirmed') {
    parts.push('Thank you.');
  }
  parts.push(question.label + (/[?.]$/.test(question.label) ? '' : '?'));

  const labels = context.definition.yesNoLabels ?? DEFAULT_YES_NO_LABELS;
  switch (question.type) {
    case 'yes_no':
      parts.push(`(${displayLabel(labels.yes)} or ${displayLabel(labels.no)})`);
      break;
    case 'single_choice':
    case 'multi_choice':
      if (asked.options.length === 0) {
        parts.push(
          question.type === 'multi_choice'
            ? 'Say the names; they will be written down as you say them.'
            : 'Say the name; it will be written down as you say it.',
        );
      } else if (asked.options.length <= maxSpokenOptions) {
        parts.push(`Options: ${asked.options.map(displayLabel).join('; ')}.`);
      } else {
        parts.push('Say the name, or search the list below.');
      }
      if (question.type === 'multi_choice') parts.push('You can name several at once.');
      break;
    case 'date':
      parts.push('Please pick the date below.');
      break;
    case 'photo':
      parts.push('Please take or upload the photo below. We will continue once it is attached.');
      break;
    default:
      break;
  }
  if (question.required !== true) parts.push('This question is optional; you can say "skip".');
  return parts.join(' ');
}

function listHint(action: RecoveryAction): string {
  switch (action) {
    case 'open_selector':
      return ' Please choose from the full list below, or say it again.';
    case 'manual_input':
      return ' Please type the answer below. You can still tap "Speak" to try again.';
    case 'switch_language':
      return ' Switch the voice language, or type the answer.';
    case 'retry_voice':
      return ' Could you say that again?';
  }
}

/** The assistant's reply to an event, or `null` when the next question says enough. */
export function eventReply(event: ConversationEvent): string | null {
  switch (event.kind) {
    case 'interpreted':
      return `I understood: ${event.display}. Is that correct? Say "yes" to confirm or "change answer".`;
    case 'unmatched':
      return `${event.matched.length > 0 ? `I got ${event.matched.join(', ')}. ` : ''}I could not match "${event.unmatched.join('", "')}" to any option.${listHint(event.action)}`;
    case 'ambiguous':
      return `${event.candidates.length > 0 ? `That could mean: ${event.candidates.join('; ')}.` : 'That could mean more than one option.'}${listHint(event.action)}`;
    case 'invalid':
      return `${event.message}${
        event.action === undefined || event.action === 'retry_voice'
          ? ' Please try again.'
          : listHint(event.action)
      }`;
    case 'capture_failed':
      return event.message;
    case 'selector_opened':
      return 'Here is the full list. Choose the answer below, or say it.';
    case 'selector_closed':
      return 'The list is closed. This question is still not answered.';
    case 'person_removed':
      return 'That household member record was removed.';
    case 'not_spoken':
      return 'This one is answered with the control below, not by voice.';
    case 'changed':
      return 'Okay, please give the answer again.';
    case 'went_back':
      return "Let's go back to the previous question.";
    case 'skipped':
      return 'Skipped.';
    case 'paused':
      return 'The survey is paused. Your answers are saved. Say "resume" or type anything to continue.';
    case 'resumed':
      return "Welcome back. Let's continue.";
    case 'nothing_to_confirm':
      return 'There is nothing to confirm yet.';
    case 'repeat':
    case 'confirmed':
      return null;
  }
}

/** Whether the question should be (re)asked after an event. */
export function shouldAsk(event: ConversationEvent): boolean {
  return [
    'confirmed',
    'skipped',
    'went_back',
    'repeat',
    'resumed',
    'changed',
    'person_removed',
  ].includes(event.kind);
}
