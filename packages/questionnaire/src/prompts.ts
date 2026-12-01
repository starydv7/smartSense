import { instanceTitle } from './answers';
import {
  type ConversationContext,
  type ConversationEvent,
  type ConversationState,
  currentQuestion,
} from './conversation';
import { DEFAULT_YES_NO_LABELS, displayLabel } from './definition';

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
          'The option list for this question is not available yet, so it cannot be answered.',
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

/** The assistant's reply to an event, or `null` when the next question says enough. */
export function eventReply(event: ConversationEvent): string | null {
  switch (event.kind) {
    case 'interpreted':
      return `I understood: ${event.display}. Is that correct? Say "yes" to confirm or "change answer".`;
    case 'unmatched':
      return `${event.matched.length > 0 ? `I got ${event.matched.join(', ')}. ` : ''}I could not match "${event.unmatched.join('", "')}" to any option. Could you say that again?`;
    case 'ambiguous':
      return `That could mean: ${event.candidates.join('; ')}. Which one did you mean?`;
    case 'invalid':
      return `${event.message} Please try again.`;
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
  return ['confirmed', 'skipped', 'went_back', 'repeat', 'resumed', 'changed'].includes(event.kind);
}
