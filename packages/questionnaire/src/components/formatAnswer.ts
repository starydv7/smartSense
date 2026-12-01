import { isEmptyAnswer } from '../answers';
import {
  type AnswerValue,
  type BilingualLabel,
  type ChoiceOption,
  DEFAULT_YES_NO_LABELS,
  displayLabel,
  type PhotoAnswer,
  type Question,
} from '../definition';

export const NOT_ANSWERED = 'Not answered';

/** Human-readable answer for review screens: bilingual option labels, Yes/No, joined selections. */
export function formatAnswer(
  question: Question,
  value: AnswerValue | undefined,
  options: readonly ChoiceOption[] = 'options' in question ? (question.options ?? []) : [],
  yesNoLabels: {
    readonly yes: BilingualLabel;
    readonly no: BilingualLabel;
  } = DEFAULT_YES_NO_LABELS,
): string {
  if (isEmptyAnswer(value)) return NOT_ANSWERED;
  const label = (item: string) => {
    const option = options.find((candidate) => candidate.value === item);
    return option === undefined ? item : displayLabel(option);
  };
  if (Array.isArray(value)) return value.map(label).join(', ');
  if (typeof value === 'boolean') return displayLabel(value ? yesNoLabels.yes : yesNoLabels.no);
  if (typeof value === 'object') {
    const photo = value as PhotoAnswer;
    const items = photo.extractedItems.filter((item) => item.trim() !== '');
    return `Photo attached${items.length === 0 ? '' : ` · ${items.join(', ')}`}${photo.reviewed ? ' (checked)' : ''}`;
  }
  return typeof value === 'string' ? label(value) : String(value);
}
