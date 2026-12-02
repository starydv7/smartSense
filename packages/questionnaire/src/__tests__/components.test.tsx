import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react-native';
import { type ReactElement, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ThemeProvider } from '@smartsense/ui';

import { testDefinition, validMember, validResponse, validShared } from '../../testing/fixtures';
import { QuestionField } from '../components/QuestionField';
import { QuestionnaireForm } from '../components/QuestionnaireForm';
import { useQuestionnaire, type UseQuestionnaireOptions } from '../components/useQuestionnaire';
import type { AnswerValue, Question } from '../definition';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};
const wrap = (ui: ReactElement) => (
  <SafeAreaProvider initialMetrics={metrics}>
    <ThemeProvider preference="light">{ui}</ThemeProvider>
  </SafeAreaProvider>
);

const question = (id: string) =>
  testDefinition.sections.flatMap((s) => s.questions).find((q) => q.id === id) as Question;

/** Opens the (mocked) native date picker for a field and picks `date`. */
async function pickDate(label: string, date: Date) {
  const { DateTimePickerAndroid } = jest.requireMock<{
    DateTimePickerAndroid: { open: jest.Mock };
  }>('@react-native-community/datetimepicker');
  await fireEvent.press(screen.getByRole('button', { name: label }));
  const { onChange } = DateTimePickerAndroid.open.mock.calls.at(-1)?.[0] as {
    onChange: (event: { type: string }, value: Date) => void;
  };
  await act(() => onChange({ type: 'set' }, date));
}

/** Renders one question with live state and records every value it reports. */
async function renderField(
  q: Question,
  initial?: AnswerValue,
  extra: { error?: string; disabled?: boolean; readOnly?: boolean } = {},
) {
  const changes: (AnswerValue | null)[] = [];
  function Harness() {
    const [value, setValue] = useState<AnswerValue | undefined>(initial);
    return (
      <QuestionField
        question={q}
        value={value}
        onChange={(next) => {
          changes.push(next);
          setValue(next ?? undefined);
        }}
        {...extra}
      />
    );
  }
  await render(wrap(<Harness />));
  return changes;
}

describe('QuestionField renders each question type from configuration', () => {
  it('text: reports strings and clears on empty', async () => {
    const changes = await renderField(question('s-name'));
    await fireEvent.changeText(screen.getByLabelText('Site name'), 'North');
    await fireEvent.changeText(screen.getByLabelText('Site name'), '');
    expect(changes).toEqual(['North', null]);
    expect(screen.getByLabelText('Site name').props.maxLength).toBe(40);
  });

  it('number: reports whole numbers', async () => {
    const changes = await renderField(question('s-count'));
    const input = screen.getByLabelText('Member count');
    expect(input.props.keyboardType).toBe('number-pad');
    await fireEvent.changeText(input, '12');
    expect(changes).toEqual([12]);
  });

  it('date: opens the date picker and stores YYYY-MM-DD', async () => {
    const changes = await renderField(question('s-date'));
    await pickDate('Visit date', new Date(2024, 4, 1));
    expect(changes).toEqual(['2024-05-01']);
  });

  it('yes_no: reports booleans', async () => {
    const changes = await renderField(question('s-flag'));
    await fireEvent.press(screen.getByRole('radio', { name: 'No' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Yes' }));
    expect(changes).toEqual([false, true]);
  });

  it('single_choice: radio list for few options, dropdown for many', async () => {
    const few = await renderField(question('s-kind'));
    await fireEvent.press(screen.getByRole('radio', { name: 'Kind C' }));
    expect(few).toEqual(['c']);
    await screen.unmount();

    const many = await renderField(question('m-group'));
    await fireEvent.press(screen.getByRole('combobox', { name: 'Group' }));
    await fireEvent.press(screen.getByRole('menuitem', { name: 'G4' }));
    expect(many).toEqual(['g4']);
  });

  it('multi_choice: toggles options into a list', async () => {
    const changes = await renderField(question('m-items'));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Item X' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Other item' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Item X' }));
    expect(changes).toEqual([['x'], ['x', 'other'], ['other']]);
  });

  it('shows required markers, validation messages, and disabled and read-only states', async () => {
    await renderField(question('s-name'), undefined, { error: 'This question is required.' });
    expect(screen.getByText('Site name *')).toBeOnTheScreen();
    expect(screen.getByRole('alert')).toHaveTextContent('This question is required.');
    await screen.unmount();

    const disabled = await renderField(question('s-kind'), undefined, { disabled: true });
    await fireEvent.press(screen.getByRole('radio', { name: 'Kind A' }));
    expect(disabled).toEqual([]);
    await screen.unmount();

    await renderField(question('m-items'), ['x', 'other'], { readOnly: true });
    expect(screen.getByLabelText('Items: Item X, Other item')).toBeOnTheScreen();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('shows a controlled error for an unsupported question type', async () => {
    await renderField({ id: 'sig', type: 'signature', label: 'Signature' } as unknown as Question);
    expect(screen.getByRole('alert')).toHaveTextContent(
      /"signature" is not a supported question type/,
    );
  });
});

function Form(props: Partial<UseQuestionnaireOptions> & { onSubmit?: () => void }) {
  const questionnaire = useQuestionnaire({ definition: testDefinition, ...props });
  return (
    <QuestionnaireForm
      questionnaire={questionnaire}
      {...(props.onSubmit === undefined ? {} : { onSubmit: props.onSubmit })}
    />
  );
}

describe('QuestionnaireForm', () => {
  it('renders sections in order and blocks Next until the page is valid', async () => {
    const onChange = jest.fn();
    await render(wrap(<Form onChange={onChange} />));
    expect(screen.getByText('Page 1 of 2 · 0% complete')).toBeOnTheScreen();
    expect(screen.getByText('Site')).toBeOnTheScreen();
    const inputs = screen.getAllByLabelText(/^(Site name|Visit date|Member count)$/);
    expect(inputs.map((node) => node.props.accessibilityLabel)).toEqual([
      'Site name',
      'Visit date',
      'Member count',
    ]);
    expect(screen.queryByRole('alert')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Fix 4 answers to continue.')).toBeOnTheScreen();

    await fireEvent.changeText(screen.getByLabelText('Site name'), 'North');
    await pickDate('Visit date', new Date(2024, 4, 1));
    await fireEvent.changeText(screen.getByLabelText('Member count'), '2');
    await fireEvent.press(screen.getByRole('radio', { name: 'No' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Site extra')).toBeOnTheScreen();
    expect(onChange).toHaveBeenLastCalledWith({
      answers: { shared: validShared, instances: [] },
      position: { sectionId: 'site-extra', instanceId: null },
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Previous' }));
    expect(screen.getByLabelText('Site name').props.value).toBe('North');
  });

  it('shows and hides a conditional question as its parent answer changes, keeping the answer', async () => {
    await render(wrap(<Form initialAnswers={{ shared: validShared, instances: [] }} />));
    expect(screen.queryByLabelText('Flag note')).toBeNull();
    await fireEvent.press(screen.getByRole('radio', { name: 'Yes' }));
    await fireEvent.changeText(screen.getByLabelText('Flag note'), 'Checked');
    await fireEvent.press(screen.getByRole('radio', { name: 'No' }));
    expect(screen.queryByLabelText('Flag note')).toBeNull();
    // A hidden required question does not block navigation.
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Site extra')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Previous' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Yes' }));
    expect(screen.getByLabelText('Flag note').props.value).toBe('Checked');
  });

  it('adds members from review, keeps their answers separate, and submits when complete', async () => {
    const onSubmit = jest.fn();
    await render(
      wrap(
        <Form
          initialAnswers={{ shared: validShared, instances: [] }}
          initialPosition={{ sectionId: 'site-extra', instanceId: null }}
          onSubmit={onSubmit}
        />,
      ),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Review answers' }));
    expect(screen.getByText('No member added yet.')).toBeOnTheScreen();

    for (const [name, age] of [
      ['Ann', '30'],
      ['Bo', '12'],
    ] as const) {
      await fireEvent.press(screen.getByRole('button', { name: 'Add member' }));
      expect(screen.getByText('Member basics')).toBeOnTheScreen();
      await fireEvent.changeText(screen.getByLabelText('Member name'), name);
      await fireEvent.changeText(screen.getByLabelText('Member age'), age);
      await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
      await fireEvent.press(screen.getByRole('checkbox', { name: 'Item X' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Review answers' }));
    }

    const first = within(screen.getByTestId('review-instance-instance-1'));
    const second = within(screen.getByTestId('review-instance-instance-2'));
    expect(first.getByText('Member 1 · Ann')).toBeOnTheScreen();
    expect(first.getByText('30')).toBeOnTheScreen();
    expect(second.getByText('Member 2 · Bo')).toBeOnTheScreen();
    expect(second.getByText('12')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Submit' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('identifies missing answers in review and returns to the question for correction', async () => {
    await render(
      wrap(
        <Form
          initialAnswers={{
            shared: validShared,
            instances: [{ id: 'instance-1', answers: { 'm-name': 'Ann', 'm-items': ['x'] } }],
          }}
          initialPosition={{ sectionId: 'member-details', instanceId: 'instance-1' }}
          onSubmit={jest.fn()}
        />,
      ),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Review answers' }));
    expect(screen.getByText('1 question needs attention before you can submit.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled();

    await fireEvent.press(
      screen.getByRole('button', { name: 'Go to first question needing attention' }),
    );
    expect(screen.getByText('This question is required.')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Member age'), '40');
    expect(screen.queryByText('This question is required.')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Review answers' }));
    expect(screen.getByRole('button', { name: 'Submit' })).not.toBeDisabled();
  });
});

describe('useQuestionnaire', () => {
  it('reports submitted vs inactive answers and jumps to a member question', async () => {
    const { result } = await renderHook(() =>
      useQuestionnaire({
        definition: testDefinition,
        initialAnswers: { ...validResponse, shared: { ...validShared, 's-note': 'stale' } },
      }),
    );
    expect(result.current.progress.complete).toBe(true);
    expect(result.current.inactiveAnswerCount).toBe(1);
    expect(result.current.submittedAnswers.shared).toEqual(validShared);

    await act(() => result.current.goToQuestion('m-items', 'instance-2'));
    expect(result.current.pages[result.current.currentIndex]?.page).toEqual({
      sectionId: 'member-details',
      instanceId: 'instance-2',
    });
    expect(result.current.focus).toEqual({ questionId: 'm-items', instanceId: 'instance-2' });

    await act(() => result.current.removeInstance('instance-1'));
    expect(result.current.answers.instances.map((i) => i.id)).toEqual(['instance-2']);
    expect(result.current.answers.instances[0]?.answers).toEqual({
      ...validMember,
      'm-name': 'Bo',
      'm-age': 12,
    });
  });
});
