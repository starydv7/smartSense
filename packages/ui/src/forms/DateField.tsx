import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable } from 'react-native';

import { type FieldChromeProps, fieldHint, FormField } from './FormField';
import { useInputFrameStyle } from './inputFrame';
import { Text } from '../components/Text';

export interface DateFieldProps extends FieldChromeProps {
  /** `YYYY-MM-DD`, or `null` when empty. */
  readonly value: string | null;
  readonly onChange: (value: string) => void;
  readonly minimumDate?: string;
  readonly maximumDate?: string;
  readonly placeholder?: string;
  readonly testID?: string;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Formats a local date as `YYYY-MM-DD`, without time-zone shifts. */
export function toIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Parses `YYYY-MM-DD` as a local date, or returns `undefined`. */
export function fromIsoDate(value: string | null | undefined): Date | undefined {
  const match =
    value === null || value === undefined ? null : /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match === null
    ? undefined
    : new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/** Date input that opens the platform date picker and stores `YYYY-MM-DD`. */
export function DateField({
  value,
  onChange,
  minimumDate,
  maximumDate,
  placeholder = 'Select a date',
  testID,
  ...chrome
}: DateFieldProps) {
  const [iosOpen, setIosOpen] = useState(false);
  const disabled = chrome.disabled ?? false;
  const frameStyle = useInputFrameStyle({
    focused: iosOpen,
    invalid: chrome.error !== undefined,
    disabled,
  });
  const hint = fieldHint(chrome);
  const current = fromIsoDate(value) ?? new Date();
  const limits = {
    ...(fromIsoDate(minimumDate) === undefined
      ? {}
      : { minimumDate: fromIsoDate(minimumDate) as Date }),
    ...(fromIsoDate(maximumDate) === undefined
      ? {}
      : { maximumDate: fromIsoDate(maximumDate) as Date }),
  };

  const handle = (event: DateTimePickerEvent, date?: Date) => {
    setIosOpen(false);
    if (event.type === 'set' && date !== undefined) onChange(toIsoDate(date));
  };

  const open = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ value: current, mode: 'date', onChange: handle, ...limits });
    } else {
      setIosOpen(true);
    }
  };

  return (
    <FormField {...chrome}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={chrome.label}
        accessibilityValue={{ text: value ?? placeholder }}
        {...(hint === undefined ? {} : { accessibilityHint: hint })}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={open}
        style={frameStyle}
      >
        <Text color={value === null ? 'textSecondary' : 'textPrimary'}>{value ?? placeholder}</Text>
      </Pressable>
      {iosOpen ? (
        <DateTimePicker
          value={current}
          mode="date"
          display="inline"
          onChange={handle}
          {...limits}
        />
      ) : null}
    </FormField>
  );
}
