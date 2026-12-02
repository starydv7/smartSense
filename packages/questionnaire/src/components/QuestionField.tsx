import { createContext, type ReactNode, useContext, useState } from 'react';
import { Image, View } from 'react-native';

import {
  Button,
  Checkbox,
  DateField,
  FormField,
  NumberField,
  RadioGroup,
  Select,
  Text,
  TextField,
  useTheme,
} from '@smartsense/ui';

import {
  type AnswerValue,
  type BilingualLabel,
  type ChoiceOption,
  DEFAULT_YES_NO_LABELS,
  displayLabel,
  type PhotoAnswer,
  type PhotoQuestion,
  type Question,
} from '../definition';
import { formatAnswer } from './formatAnswer';

/** Device features the photo question needs, supplied by the app (camera, gallery, OCR). */
export interface PhotoServices {
  /** Takes or picks a photo and returns a durable local file, or `null` when cancelled. */
  capture(
    source: 'camera' | 'library',
  ): Promise<{ readonly uri: string; readonly mimeType: string } | null>;
  /** On-device text recognition. When absent, the user enters the items manually. */
  readonly recognizeText?: (uri: string) => Promise<string>;
}

interface QuestionnaireServices {
  readonly photo?: PhotoServices;
}

const ServicesContext = createContext<QuestionnaireServices>({});

export function QuestionnaireServicesProvider({
  photo,
  children,
}: QuestionnaireServices & { readonly children: ReactNode }) {
  return (
    <ServicesContext.Provider value={photo === undefined ? {} : { photo }}>
      {children}
    </ServicesContext.Provider>
  );
}

export interface QuestionFieldProps {
  readonly question: Question;
  readonly value: AnswerValue | undefined;
  /** `null` clears the answer. */
  readonly onChange: (value: AnswerValue | null) => void;
  /** Options that currently apply, for choice questions. Defaults to the question's inline options; pass catalog options here. */
  readonly options?: readonly ChoiceOption[];
  readonly yesNoLabels?: { readonly yes: BilingualLabel; readonly no: BilingualLabel };
  /** Validation message to show. */
  readonly error?: string;
  readonly disabled?: boolean;
  /** Shows the answer as text instead of an input. */
  readonly readOnly?: boolean;
  /** Focuses text inputs when mounted, e.g. after jumping to this question. */
  readonly autoFocus?: boolean;
  /**
   * Shows every approved option as an open list (with search for long lists) instead of
   * a dropdown or a capped search. Used when a spoken answer could not be matched.
   */
  readonly expanded?: boolean;
}

/** Above this many options, single choices render as a dropdown instead of a radio list. */
const maxRadioOptions = 5;
/** Search results shown at once in searchable lists. */
const maxSearchResults = 30;
/** Expanded lists longer than this get a search box. */
const searchFrom = 8;

interface UnknownQuestion {
  readonly id: string;
  readonly type: string;
  readonly label?: string;
}

/** Shown instead of crashing when a question has a type this renderer does not know. */
export function UnsupportedQuestion({ question }: { readonly question: UnknownQuestion }) {
  const { colors, spacing, radius, sizes } = useTheme();
  return (
    <View
      accessible
      accessibilityRole="alert"
      style={{
        padding: spacing.md,
        gap: spacing.xs,
        borderRadius: radius.md,
        borderWidth: sizes.borderWidth,
        borderColor: colors.danger,
      }}
    >
      <Text variant="label">{question.label ?? question.id}</Text>
      <Text variant="caption" color="danger">
        {`This question cannot be displayed: "${question.type}" is not a supported question type.`}
      </Text>
    </View>
  );
}

function ReadOnlyAnswer({
  question,
  value,
  options,
}: Pick<QuestionFieldProps, 'question' | 'value' | 'options'>) {
  const { spacing } = useTheme();
  const answer = formatAnswer(question, value, options);
  return (
    <View
      style={{ gap: spacing.xxs }}
      accessible
      accessibilityLabel={`${question.label}: ${answer}`}
    >
      <Text variant="label">{question.label}</Text>
      <Text color="textSecondary">{answer}</Text>
    </View>
  );
}

/** Search box plus a filtered, capped list, for long option lists (states, occupations, antibiotics). */
function SearchableChoice({
  options,
  selected,
  multiple,
  disabled,
  onToggle,
  showAll = false,
}: {
  readonly options: readonly ChoiceOption[];
  readonly selected: readonly string[];
  readonly multiple: boolean;
  readonly disabled: boolean;
  readonly onToggle: (value: string) => void;
  /** Lists every match instead of the first {@link maxSearchResults}. */
  readonly showAll?: boolean;
}) {
  const { spacing } = useTheme();
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const matches = options.filter(
    (option) =>
      needle === '' ||
      option.label.toLowerCase().includes(needle) ||
      (option.labelKn?.includes(query.trim()) ?? false),
  );
  const shown = showAll ? matches : matches.slice(0, maxSearchResults);
  return (
    <View style={{ gap: spacing.xs }}>
      <TextField
        label="Search"
        value={query}
        onChangeText={setQuery}
        disabled={disabled}
        autoCorrect={false}
      />
      {shown.map((option) => (
        <Checkbox
          key={option.value}
          label={displayLabel(option)}
          checked={selected.includes(option.value)}
          disabled={disabled}
          onChange={() => onToggle(option.value)}
        />
      ))}
      <Text variant="caption" color="textSecondary">
        {matches.length > shown.length
          ? `Showing ${shown.length} of ${matches.length}. Type to narrow the list.`
          : matches.length === 0
            ? 'No options match.'
            : multiple
              ? 'Tick every option that applies.'
              : 'Tick one option.'}
      </Text>
    </View>
  );
}

/** Pulls likely item names out of recognised text: one per non-empty line. A person must review them. */
export function extractCandidateLines(text: string): string[] {
  const seen = new Set<string>();
  const items: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const item = line.replace(/\s+/g, ' ').trim();
    const key = item.toLowerCase();
    if (item.length >= 3 && !seen.has(key)) {
      seen.add(key);
      items.push(item);
    }
  }
  return items;
}

function PhotoField({
  question,
  value,
  onChange,
  error,
  disabled,
}: {
  readonly question: PhotoQuestion;
  readonly value: PhotoAnswer | undefined;
  readonly onChange: (value: AnswerValue | null) => void;
  readonly error?: string;
  readonly disabled: boolean;
}) {
  const { spacing, radius } = useTheme();
  const { photo: services } = useContext(ServicesContext);
  const [busy, setBusy] = useState<'capture' | 'ocr' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const update = (changes: Partial<PhotoAnswer>) => {
    if (value !== undefined)
      onChange({ ...value, ...changes, reviewed: changes.reviewed ?? false });
  };

  const capture = async (source: 'camera' | 'library') => {
    if (services === undefined) return;
    setBusy('capture');
    setProblem(null);
    try {
      const file = await services.capture(source);
      if (file !== null) {
        onChange({
          kind: 'photo',
          uri: file.uri,
          mimeType: file.mimeType,
          recognizedText: null,
          extractedItems: [],
          reviewed: false,
        });
      }
    } catch (error) {
      // Photo services throw user-facing messages (permission, file type, size).
      setProblem(
        error instanceof Error && error.message !== ''
          ? error.message
          : 'The photo could not be saved. Please try again.',
      );
    } finally {
      setBusy(null);
    }
  };

  const recognize = async () => {
    if (value === undefined || services?.recognizeText === undefined) return;
    setBusy('ocr');
    setProblem(null);
    try {
      const text = await services.recognizeText(value.uri);
      update({ recognizedText: text, extractedItems: extractCandidateLines(text) });
    } catch {
      setProblem('Text could not be read from this photo. Enter the names manually.');
    } finally {
      setBusy(null);
    }
  };

  const items = value?.extractedItems ?? [];
  const setItems = (next: readonly string[]) => update({ extractedItems: next });

  return (
    <FormField
      label={question.label}
      required={question.required === true}
      disabled={disabled}
      {...(question.helpText === undefined ? {} : { helperText: question.helpText })}
      {...(error === undefined ? {} : { error })}
    >
      {services === undefined ? (
        <Text color="danger">Photo capture is not available in this app.</Text>
      ) : (
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Button
            title={value === undefined ? 'Take photo' : 'Retake'}
            variant="secondary"
            disabled={disabled}
            loading={busy === 'capture'}
            onPress={() => void capture('camera')}
          />
          <Button
            title="Choose from gallery"
            variant="secondary"
            disabled={disabled || busy !== null}
            onPress={() => void capture('library')}
          />
        </View>
      )}
      {problem === null ? null : (
        <Text variant="caption" color="danger" accessibilityRole="alert">
          {problem}
        </Text>
      )}
      {value === undefined ? null : (
        <View style={{ gap: spacing.sm }}>
          <Image
            source={{ uri: value.uri }}
            accessibilityLabel="Attached photo"
            style={{ width: '100%', height: 220, borderRadius: radius.md }}
            resizeMode="contain"
          />
          {services?.recognizeText === undefined ? (
            <Text variant="caption" color="textSecondary">
              Automatic text reading is not set up on this device. Enter the names from the photo
              below.
            </Text>
          ) : (
            <Button
              title="Read text from photo"
              variant="secondary"
              loading={busy === 'ocr'}
              disabled={disabled}
              onPress={() => void recognize()}
            />
          )}
          <Text variant="label">Names read from the photo (check and correct)</Text>
          {items.map((item, index) => (
            <View
              key={index}
              style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm }}
            >
              <View style={{ flex: 1 }}>
                <TextField
                  label={`Name ${index + 1}`}
                  value={item}
                  disabled={disabled}
                  onChangeText={(text) =>
                    setItems(items.map((existing, i) => (i === index ? text : existing)))
                  }
                />
              </View>
              <Button
                title="Remove"
                variant="ghost"
                disabled={disabled}
                onPress={() => setItems(items.filter((_, i) => i !== index))}
              />
            </View>
          ))}
          <Button
            title="Add a name"
            variant="ghost"
            disabled={disabled}
            onPress={() => setItems([...items, ''])}
          />
          {question.requireReview === true ? (
            <Checkbox
              label="I have checked these names against the photo"
              checked={value.reviewed}
              disabled={disabled}
              onChange={(checked) =>
                onChange({
                  ...value,
                  extractedItems: items.map((i) => i.trim()).filter(Boolean),
                  reviewed: checked,
                })
              }
            />
          ) : null}
          <Button
            title="Remove photo"
            variant="ghost"
            disabled={disabled}
            onPress={() => onChange(null)}
          />
        </View>
      )}
    </FormField>
  );
}

/** Renders the input for one question, chosen by its `type`, using `@smartsense/ui` components. */
export function QuestionField({
  question,
  value,
  onChange,
  options = 'options' in question ? (question.options ?? []) : [],
  yesNoLabels = DEFAULT_YES_NO_LABELS,
  error,
  disabled = false,
  readOnly = false,
  autoFocus = false,
  expanded = false,
}: QuestionFieldProps) {
  if (readOnly) return <ReadOnlyAnswer question={question} value={value} options={options} />;

  const chrome = {
    label: question.label,
    required: question.required === true,
    disabled,
    ...(question.helpText === undefined ? {} : { helperText: question.helpText }),
    ...(error === undefined ? {} : { error }),
  };
  const placeholder =
    question.placeholder === undefined ? {} : { placeholder: question.placeholder };
  const labelled = options.map((option) => ({
    value: option.value,
    label: displayLabel(option),
    disabled,
  }));

  switch (question.type) {
    case 'text':
      return (
        <TextField
          {...chrome}
          {...placeholder}
          value={typeof value === 'string' ? value : ''}
          onChangeText={(text) => onChange(text === '' ? null : text)}
          autoFocus={autoFocus}
          returnKeyType="next"
          {...(question.charset === 'digits' ? { keyboardType: 'number-pad' as const } : {})}
          {...(question.charset === undefined
            ? {}
            : { autoCapitalize: 'characters' as const, autoCorrect: false })}
          {...(question.maxLength === undefined ? {} : { maxLength: question.maxLength })}
        />
      );
    case 'number':
      if (question.display === 'list' && question.min !== undefined && question.max !== undefined) {
        const range = Array.from({ length: question.max - question.min + 1 }, (_, i) =>
          String((question.min as number) + i),
        );
        if (expanded) {
          return (
            <RadioGroup
              {...chrome}
              options={range.map((n) => ({ value: n, label: n, disabled }))}
              value={typeof value === 'number' ? String(value) : null}
              onChange={(choice) => onChange(Number(choice))}
            />
          );
        }
        return (
          <Select
            {...chrome}
            options={range.map((n) => ({ value: n, label: n }))}
            value={typeof value === 'number' ? String(value) : null}
            onChange={(choice) => onChange(Number(choice))}
          />
        );
      }
      return (
        <NumberField
          {...chrome}
          {...placeholder}
          value={typeof value === 'number' ? value : null}
          onChangeValue={onChange}
          allowNegative={question.min === undefined || question.min < 0}
          autoFocus={autoFocus}
        />
      );
    case 'date':
      return (
        <DateField
          {...chrome}
          {...placeholder}
          value={typeof value === 'string' ? value : null}
          onChange={onChange}
          {...(question.minDate === undefined ? {} : { minimumDate: question.minDate })}
          {...(question.maxDate === undefined ? {} : { maximumDate: question.maxDate })}
        />
      );
    case 'yes_no':
      return (
        <RadioGroup
          {...chrome}
          options={[
            { value: 'yes', label: displayLabel(yesNoLabels.yes), disabled },
            { value: 'no', label: displayLabel(yesNoLabels.no), disabled },
          ]}
          value={typeof value === 'boolean' ? (value ? 'yes' : 'no') : null}
          onChange={(choice) => onChange(choice === 'yes')}
        />
      );
    case 'single_choice': {
      if (options.length === 0) {
        // No list loaded yet: the answer is written as given.
        return (
          <TextField
            {...chrome}
            helperText="No list is loaded yet. Write the answer as given."
            value={typeof value === 'string' ? value : ''}
            onChangeText={(text) => onChange(text.trim() === '' ? null : text)}
          />
        );
      }
      const current = typeof value === 'string' ? value : null;
      if (question.searchable === true || (expanded && options.length > searchFrom)) {
        return (
          <FormField {...chrome}>
            {current === null ? null : (
              <Text>{`Selected: ${displayLabel(options.find((o) => o.value === current) ?? { label: current })}`}</Text>
            )}
            <SearchableChoice
              options={options}
              selected={current === null ? [] : [current]}
              multiple={false}
              disabled={disabled}
              showAll={expanded}
              onToggle={(choice) => onChange(choice === current ? null : choice)}
            />
          </FormField>
        );
      }
      return options.length > maxRadioOptions && !expanded ? (
        <Select
          {...chrome}
          {...placeholder}
          options={labelled}
          value={current}
          onChange={onChange}
        />
      ) : (
        <RadioGroup {...chrome} options={labelled} value={current} onChange={onChange} />
      );
    }
    case 'multi_choice': {
      if (options.length === 0) {
        // No list loaded yet: comma-separated names, written as given.
        return (
          <TextField
            {...chrome}
            helperText="No list is loaded yet. Write the names separated by commas."
            value={Array.isArray(value) ? value.join(', ') : ''}
            onChangeText={(text) => {
              const items = text
                .split(',')
                .map((item) => item.trim())
                .filter((item) => item !== '');
              onChange(items.length === 0 ? null : [...new Set(items)]);
            }}
          />
        );
      }
      const selected = Array.isArray(value) ? value : [];
      const toggle = (choice: string) =>
        onChange(
          selected.includes(choice)
            ? selected.filter((item) => item !== choice)
            : [...selected, choice],
        );
      return (
        <FormField {...chrome}>
          {question.searchable === true || (expanded && options.length > searchFrom) ? (
            <>
              {selected.length === 0 ? null : (
                <Text>{`Selected: ${formatAnswer(question, selected, options)}`}</Text>
              )}
              <SearchableChoice
                options={options}
                selected={selected}
                multiple
                disabled={disabled}
                showAll={expanded}
                onToggle={toggle}
              />
            </>
          ) : (
            options.map((option) => (
              <Checkbox
                key={option.value}
                label={displayLabel(option)}
                checked={selected.includes(option.value)}
                disabled={disabled}
                onChange={() => toggle(option.value)}
              />
            ))
          )}
        </FormField>
      );
    }
    case 'photo':
      return (
        <PhotoField
          question={question}
          value={
            typeof value === 'object' && !Array.isArray(value) ? (value as PhotoAnswer) : undefined
          }
          onChange={onChange}
          disabled={disabled}
          {...(error === undefined ? {} : { error })}
        />
      );
    default:
      return <UnsupportedQuestion question={question as UnknownQuestion} />;
  }
}
