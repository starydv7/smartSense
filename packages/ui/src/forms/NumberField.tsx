import { useState } from 'react';

import { TextField, type TextFieldProps } from './TextField';

export interface NumberFieldProps extends Omit<
  TextFieldProps,
  'value' | 'onChangeText' | 'keyboardType' | 'inputMode'
> {
  /** `null` when the field is empty. */
  readonly value: number | null;
  readonly onChangeValue: (value: number | null) => void;
  /** Allows a decimal point. Defaults to `false` (integers only). */
  readonly allowDecimal?: boolean;
  /** Allows a leading minus sign. Defaults to `false`. */
  readonly allowNegative?: boolean;
}

interface ParsedNumber {
  readonly text: string;
  readonly value: number | null;
}

/** Strips characters that are not allowed and parses the remainder. */
function parseNumberInput(
  input: string,
  allowDecimal: boolean,
  allowNegative: boolean,
): ParsedNumber {
  const negative = allowNegative && input.trimStart().startsWith('-');
  let digits = input.replace(allowDecimal ? /[^0-9.]/g : /[^0-9]/g, '');
  if (allowDecimal) {
    const [whole = '', ...fraction] = digits.split('.');
    digits = fraction.length > 0 ? `${whole}.${fraction.join('')}` : whole;
  }
  const text = `${negative ? '-' : ''}${digits}`;
  const parsed = Number(text);
  const complete = digits !== '' && digits !== '.' && !text.endsWith('.');
  return { text, value: complete && Number.isFinite(parsed) ? parsed : null };
}

/**
 * Numeric text input. Keeps the typed text (such as `"12."`) while editing and
 * reports a parsed number, or `null` when the text is empty or incomplete.
 */
export function NumberField({
  value,
  onChangeValue,
  allowDecimal = false,
  allowNegative = false,
  ...fieldProps
}: NumberFieldProps) {
  const [text, setText] = useState(value === null ? '' : String(value));
  const [previousValue, setPreviousValue] = useState(value);

  // Follow external value changes during render (no extra effect pass), keeping
  // in-progress text such as "12." when it already represents the new value.
  if (value !== previousValue) {
    setPreviousValue(value);
    if (parseNumberInput(text, allowDecimal, allowNegative).value !== value) {
      setText(value === null ? '' : String(value));
    }
  }

  return (
    <TextField
      {...fieldProps}
      value={text}
      keyboardType={allowDecimal ? 'decimal-pad' : 'number-pad'}
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      onChangeText={(input) => {
        const parsed = parseNumberInput(input, allowDecimal, allowNegative);
        setText(parsed.text);
        if (parsed.value !== value) onChangeValue(parsed.value);
      }}
    />
  );
}
