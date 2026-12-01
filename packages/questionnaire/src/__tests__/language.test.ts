import type { ChoiceOption } from '../definition';
import {
  matchOptions,
  parseKannadaNumber,
  parseSpokenNumber,
  parseYesNo,
  stripPrefixes,
  toCode,
  toEnglishDigits,
} from '../language';

const symptoms: ChoiceOption[] = [
  { value: 'Fever (>38.3°C or >101°F)', label: 'Fever (>38.3°C or >101°F)', labelKn: 'ಜ್ವರ' },
  { value: 'Chills and rigors', label: 'Chills and rigors', labelKn: 'ಶೀತದ ಅನುಭವದೊಂದಿಗೆ ನಡುಗುವುದು' },
  { value: 'Headache', label: 'Headache', labelKn: 'ತಲೆನೋವು' },
  { value: 'Myalgia (muscle pain)', label: 'Myalgia (muscle pain)', labelKn: 'ಸ್ನಾಯು ನೋವು' },
  {
    value: 'Cough (with or without sputum)',
    label: 'Cough (with or without sputum)',
    labelKn: 'ಕೆಮ್ಮು',
  },
  { value: 'Joint pain (arthralgia)', label: 'Joint pain (arthralgia)', labelKn: 'ಸಂಧಿ ನೋವು' },
  { value: 'Others', label: 'Others', labelKn: 'ಇತರೆ' },
];

describe('digits, codes and numbers', () => {
  it('converts Kannada digits to English digits', () => {
    expect(toEnglishDigits('೧೨೩')).toBe('123');
    expect(toEnglishDigits('A-೧೦೨')).toBe('A-102');
  });

  it('converts spoken codes: Kannada letter names and digits, without guessing other words', () => {
    expect(toCode('ಎ ೧೦೨', true)).toBe('A102');
    expect(toCode('ಬಿ 12', true)).toBe('B12');
    expect(toCode('A 102', true)).toBe('A102');
    expect(toCode('ಎ ೧೦೨', false)).toBe('ಎ102');
    expect(toCode('ಮನೆ 5', true)).toBe('ಮನೆ5');
  });

  it('parses Kannada number words', () => {
    expect(parseKannadaNumber('ಐದು')).toBe(5);
    expect(parseKannadaNumber('ಹತ್ತು')).toBe(10);
    expect(parseKannadaNumber('ಇಪ್ಪತ್ತೈದು')).toBe(25);
    expect(parseKannadaNumber('ಇಪ್ಪತ್ತು ಐದು')).toBe(25);
    expect(parseKannadaNumber('ಅರವತ್ತೆರಡು')).toBe(62);
    expect(parseKannadaNumber('ನೂರು')).toBe(100);
    expect(parseKannadaNumber('ನೂರ ಹತ್ತು')).toBe(110);
    expect(parseKannadaNumber('ಮನೆ')).toBeNull();
  });

  it('parses spoken numbers in English digits, Kannada digits, or Kannada words when allowed', () => {
    expect(parseSpokenNumber('45', false)).toBe(45);
    expect(parseSpokenNumber('೪೫', false)).toBe(45);
    expect(parseSpokenNumber('ನಲವತ್ತೈದು', true)).toBe(45);
    expect(parseSpokenNumber('ನಲವತ್ತೈದು', false)).toBeNull();
    expect(parseSpokenNumber('forty', true)).toBeNull();
  });

  it('removes introductory phrases from names', () => {
    expect(stripPrefixes('My name is Ravi Kumar', ['my name is'])).toBe('Ravi Kumar');
    expect(stripPrefixes('Ravi Kumar', ['my name is'])).toBe('Ravi Kumar');
  });

  it('recognises Yes/No in English and Kannada', () => {
    const labels = { yes: ['Yes', 'ಹೌದು'], no: ['No', 'ಇಲ್ಲ'] };
    expect(parseYesNo('yes', labels)).toBe(true);
    expect(parseYesNo('ಹೌದು', labels)).toBe(true);
    expect(parseYesNo('No.', labels)).toBe(false);
    expect(parseYesNo('ಇಲ್ಲ', labels)).toBe(false);
    expect(parseYesNo('maybe', labels)).toBeNull();
  });
});

describe('matchOptions', () => {
  it('matches English, parenthesised and Kannada names', () => {
    expect(matchOptions(symptoms, 'headache').matched).toEqual(['Headache']);
    expect(matchOptions(symptoms, 'muscle pain').matched).toEqual(['Myalgia (muscle pain)']);
    expect(matchOptions(symptoms, 'ಜ್ವರ').matched).toEqual(['Fever (>38.3°C or >101°F)']);
  });

  it('matches several options in one sentence, in English, Kannada or mixed', () => {
    expect(matchOptions(symptoms, 'I have fever and cough')).toEqual({
      matched: ['Fever (>38.3°C or >101°F)', 'Cough (with or without sputum)'],
      unmatched: [],
    });
    expect(matchOptions(symptoms, 'ಜ್ವರ ಮತ್ತು ಕೆಮ್ಮು').matched).toEqual([
      'Fever (>38.3°C or >101°F)',
      'Cough (with or without sputum)',
    ]);
    expect(matchOptions(symptoms, 'fever ಮತ್ತು ತಲೆನೋವು').matched).toEqual([
      'Fever (>38.3°C or >101°F)',
      'Headache',
    ]);
  });

  it('keeps multi-word options whole instead of splitting at "and"', () => {
    expect(matchOptions(symptoms, 'chills and rigors')).toEqual({
      matched: ['Chills and rigors'],
      unmatched: [],
    });
  });

  it('reports words that match no option instead of dropping them', () => {
    expect(matchOptions(symptoms, 'fever and back ache')).toEqual({
      matched: ['Fever (>38.3°C or >101°F)'],
      unmatched: ['back ache'],
    });
    expect(matchOptions(symptoms, 'stomach upset').matched).toEqual([]);
  });

  it('does not match phrases shared by several options', () => {
    // "pain" is part of several options, so it is not treated as a name of any of them.
    expect(matchOptions(symptoms, 'pain').matched).toEqual([]);
  });
});
