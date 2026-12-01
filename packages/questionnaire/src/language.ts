import type { ChoiceOption } from './definition';

const kannadaDigits = '೦೧೨೩೪೫೬೭೮೯';

/** Replaces Kannada digits with English digits: "೧೨೩" -> "123". Other characters are kept. */
export function toEnglishDigits(text: string): string {
  return text.replace(/[೦-೯]/g, (digit) => String(kannadaDigits.indexOf(digit)));
}

/**
 * Kannada spellings of English letter names, as speech recognition writes them.
 * Needs review by a Kannada speaker before production use.
 */
export const KANNADA_LETTER_NAMES: Readonly<Record<string, string>> = {
  ಎ: 'A',
  ಬಿ: 'B',
  ಸಿ: 'C',
  ಡಿ: 'D',
  ಇ: 'E',
  ಎಫ್: 'F',
  ಜಿ: 'G',
  ಎಚ್: 'H',
  ಐ: 'I',
  ಜೆ: 'J',
  ಕೆ: 'K',
  ಎಲ್: 'L',
  ಎಂ: 'M',
  ಎನ್: 'N',
  ಒ: 'O',
  ಪಿ: 'P',
  ಕ್ಯೂ: 'Q',
  ಆರ್: 'R',
  ಎಸ್: 'S',
  ಟಿ: 'T',
  ಯು: 'U',
  ವಿ: 'V',
  ಡಬ್ಲ್ಯೂ: 'W',
  ಎಕ್ಸ್: 'X',
  ವೈ: 'Y',
  ಝಡ್: 'Z',
  ಜೆಡ್: 'Z',
};

/**
 * Converts a spoken code to its written form: Kannada digits become English digits,
 * whole words that are Kannada letter names become English letters, and the spaces
 * between spoken parts are removed ("ಎ ೧೨" -> "A12"). Words that are not letter names
 * are left as they are, so the result fails validation instead of being guessed.
 */
export function toCode(text: string, convertLetters: boolean): string {
  return toEnglishDigits(text)
    .normalize('NFC')
    .trim()
    .split(/\s+/)
    .map((word) =>
      convertLetters ? (KANNADA_LETTER_NAMES[word.replace(/[\u200c\u200d]/g, '')] ?? word) : word,
    )
    .join('');
}

// Kannada number words. Compound tens (21-99) are built from the tens word by
// replacing its final vowel sign with the unit's initial vowel, e.g.
// ಇಪ್ಪತ್ತು + ಐದು -> ಇಪ್ಪತ್ತೈದು. Needs review by a Kannada speaker before production use.
const units = ['ಸೊನ್ನೆ', 'ಒಂದು', 'ಎರಡು', 'ಮೂರು', 'ನಾಲ್ಕು', 'ಐದು', 'ಆರು', 'ಏಳು', 'ಎಂಟು', 'ಒಂಬತ್ತು'];
const teens = [
  'ಹತ್ತು',
  'ಹನ್ನೊಂದು',
  'ಹನ್ನೆರಡು',
  'ಹದಿಮೂರು',
  'ಹದಿನಾಲ್ಕು',
  'ಹದಿನೈದು',
  'ಹದಿನಾರು',
  'ಹದಿನೇಳು',
  'ಹದಿನೆಂಟು',
  'ಹತ್ತೊಂಬತ್ತು',
];
const tens: Readonly<Record<number, string>> = {
  20: 'ಇಪ್ಪತ್ತು',
  30: 'ಮೂವತ್ತು',
  40: 'ನಲವತ್ತು',
  50: 'ಐವತ್ತು',
  60: 'ಅರವತ್ತು',
  70: 'ಎಪ್ಪತ್ತು',
  80: 'ಎಂಬತ್ತು',
  90: 'ತೊಂಬತ್ತು',
};
const vowelSigns: Readonly<Record<string, string>> = {
  ಅ: '',
  ಆ: 'ಾ',
  ಇ: 'ಿ',
  ಈ: 'ೀ',
  ಉ: 'ು',
  ಎ: 'ೆ',
  ಏ: 'ೇ',
  ಐ: 'ೈ',
  ಒ: 'ೊ',
  ಓ: 'ೋ',
};

function fuse(tensWord: string, unitWord: string): string {
  const stem = tensWord.slice(0, -1); // drop the final "ು"
  const first = unitWord.charAt(0);
  const sign = vowelSigns[first];
  return sign === undefined ? stem + unitWord : stem + sign + unitWord.slice(1);
}

const numberWords: ReadonlyMap<string, number> = (() => {
  const map = new Map<string, number>();
  units.forEach((word, value) => map.set(word, value));
  teens.forEach((word, i) => map.set(word, 10 + i));
  for (const [value, word] of Object.entries(tens)) {
    map.set(word, Number(value));
    units.slice(1).forEach((unit, i) => map.set(fuse(word, unit), Number(value) + i + 1));
  }
  map.set('ನೂರು', 100);
  return map;
})();

/**
 * Parses Kannada number words from 0 to 199: single words ("ಇಪ್ಪತ್ತೈದು"), spaced
 * parts ("ಇಪ್ಪತ್ತು ಐದು") and hundreds ("ನೂರ ಹತ್ತು"). Returns `null` for anything else.
 */
export function parseKannadaNumber(text: string): number | null {
  const words = text
    .normalize('NFC')
    .replace(/[\u200c\u200d]/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return null;
  let total = 0;
  let rest = words;
  if (['ನೂರು', 'ನೂರ', 'ನೂರಾ'].includes(rest[0] ?? '')) {
    total = 100;
    rest = rest.slice(1);
    if (rest.length === 0) return total;
  }
  const values = rest.map((word) => numberWords.get(word));
  if (values.some((value) => value === undefined)) return null;
  const [first, second] = values as number[];
  if (values.length === 1) return total + (first ?? 0);
  // Spaced form: a round ten followed by a unit, e.g. "ಇಪ್ಪತ್ತು ಐದು".
  if (
    values.length === 2 &&
    first !== undefined &&
    second !== undefined &&
    first >= 20 &&
    first % 10 === 0 &&
    second >= 1 &&
    second <= 9
  ) {
    return total + first + second;
  }
  return null;
}

/** Parses a spoken whole number: English or Kannada digits, or Kannada number words when allowed. */
export function parseSpokenNumber(text: string, allowKannadaWords: boolean): number | null {
  const digits = toEnglishDigits(text).replace(/[\s,]/g, '');
  if (/^-?\d+$/.test(digits)) {
    const value = Number(digits);
    return Number.isSafeInteger(value) ? value : null;
  }
  return allowKannadaWords ? parseKannadaNumber(text) : null;
}

/** Lower-cases, drops zero-width joiners and punctuation, and collapses spaces. */
export function normalizeSpeech(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\u200c\u200d]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();
}

/** Removes the first matching leading phrase, e.g. "my name is Ravi" -> "Ravi". */
export function stripPrefixes(text: string, prefixes: readonly string[]): string {
  const trimmed = text.trim();
  for (const prefix of prefixes) {
    if (normalizeSpeech(trimmed).startsWith(`${normalizeSpeech(prefix)} `)) {
      const words = normalizeSpeech(prefix).split(' ').length;
      return trimmed
        .split(/\s+/)
        .slice(words)
        .join(' ')
        .replace(/^[\s,.:;-]+/, '');
    }
  }
  return trimmed;
}

/** Words that join several answers in one sentence ("fever and cough"). */
const connectors = new Set(['and', 'ಮತ್ತು', 'also']);

/**
 * Phrases that identify an option: its full English and Kannada labels, and their
 * parts around "/" and parentheses (e.g. "Myalgia (muscle pain)" -> "myalgia",
 * "muscle pain"). Parts shared by several options are dropped as ambiguous.
 */
function optionPhrases(options: readonly ChoiceOption[]): { phrase: string; value: string }[] {
  const owners = new Map<string, Set<string>>();
  const add = (text: string | undefined, value: string) => {
    if (text === undefined) return;
    const phrase = normalizeSpeech(text);
    if (phrase.length < 2) return;
    const set = owners.get(phrase) ?? new Set<string>();
    set.add(value);
    owners.set(phrase, set);
  };
  for (const option of options) {
    for (const label of [option.label, option.labelKn]) {
      if (label === undefined) continue;
      add(label, option.value);
      const outside = label.replace(/\([^)]*\)/g, ' ');
      add(outside, option.value);
      for (const inside of label.match(/\(([^)]*)\)/g) ?? [])
        add(inside.slice(1, -1), option.value);
      for (const part of outside.split('/')) add(part, option.value);
    }
    add(option.value, option.value);
  }
  return [...owners.entries()]
    .filter(([, values]) => values.size === 1)
    .map(([phrase, values]) => ({ phrase, value: [...values][0] as string }))
    .sort((a, b) => b.phrase.length - a.phrase.length);
}

export interface OptionMatch {
  /** Matched option values, in the order spoken. */
  readonly matched: readonly string[];
  /** Spoken parts that match no option. Never silently dropped. */
  readonly unmatched: readonly string[];
}

/**
 * Finds the options named in a spoken answer, in English or Kannada. Longer phrases are
 * matched first so "Chills and rigors" is not split at "and". The remaining text is
 * split at connecting words; every part that names no option is reported as unmatched.
 */
export function matchOptions(options: readonly ChoiceOption[], utterance: string): OptionMatch {
  let text = ` ${normalizeSpeech(utterance)} `;
  const found: { at: number; value: string }[] = [];
  for (const { phrase, value } of optionPhrases(options)) {
    let index = text.indexOf(` ${phrase} `);
    while (index !== -1) {
      if (!found.some((match) => match.value === value)) found.push({ at: index, value });
      text = `${text.slice(0, index)} ${'\u0000'.repeat(phrase.length)} ${text.slice(index + phrase.length + 2)}`;
      index = text.indexOf(` ${phrase} `);
    }
  }
  // Split what is left at connecting words. A part that contains a matched phrase is
  // accounted for ("I have <fever>"); a part without one names nothing we know.
  const parts: string[][] = [];
  let current: string[] = [];
  for (const word of text.split(/\s+/)) {
    if (word === '') continue;
    if (connectors.has(word)) {
      parts.push(current);
      current = [];
    } else {
      current.push(word);
    }
  }
  parts.push(current);
  const unmatched = parts
    .filter((part) => part.length > 0 && !part.some((word) => word.includes('\u0000')))
    .map((part) => part.join(' '));
  return { matched: found.sort((a, b) => a.at - b.at).map((match) => match.value), unmatched };
}

const yesWords = new Set(['yes', 'ಹೌದು']);
const noWords = new Set(['no', 'ಇಲ್ಲ']);

/** "yes"/"ಹೌದು" -> true, "no"/"ಇಲ್ಲ" -> false, plus the configured labels; otherwise `null`. */
export function parseYesNo(
  utterance: string,
  labels: { yes: readonly string[]; no: readonly string[] },
): boolean | null {
  const text = normalizeSpeech(utterance);
  const is = (words: Set<string>, extra: readonly string[]) =>
    words.has(text) || extra.some((label) => normalizeSpeech(label) === text);
  if (is(yesWords, labels.yes)) return true;
  if (is(noWords, labels.no)) return false;
  return null;
}
