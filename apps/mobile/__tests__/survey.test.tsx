import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import {
  ConversationalSurvey,
  type ConversationContext,
  type ResponseAnswers,
  type SpeechRecognizer,
} from '@smartsense/questionnaire';
import { ThemeProvider } from '@smartsense/ui';

import RootLayout from '../app/_layout';
import HomeScreen from '../app/index';
import SurveyScreen from '../app/survey';
import { chwQuestionnaire } from '../questionnaires/chw/definition';
import { chwValidators } from '../questionnaires/chw/validators';
import { questionnaireStore } from '../services/questionnaires';
import { useAppStore } from '../state/appStore';

/** Test-only master data (codes are not real); see chwSurvey.test.ts. */
const catalogs = {
  states: [{ value: 'Karnataka', label: 'Karnataka', labelKn: 'ಕರ್ನಾಟಕ', code: 'TEST-S1' }],
  districts: [{ value: 'Mysuru', label: 'Mysuru', code: 'TEST-D1', parent: 'Karnataka' }],
  taluks: [{ value: 'Hunsur', label: 'Hunsur', code: 'TEST-T1', parent: 'Mysuru' }],
  health_facilities: [{ value: 'Test PHC', label: 'Test PHC' }],
  occupations: [],
  antibiotics: [],
};
const context: ConversationContext = {
  definition: chwQuestionnaire,
  validators: chwValidators,
  catalogs,
};

/** A household with every answer except Q8, and nobody sick, so only Q8 is left. */
const almostDone: ResponseAnswers = {
  shared: {
    Q1: 'A102',
    Q2: '123',
    Q3: 'Ravi',
    Q4: '2026-01-15',
    Q5: 'Karnataka',
    Q6: 'Mysuru',
    Q7: 'Hunsur',
    Q9: 'Test PHC',
    Q10: false,
  },
  instances: [],
};

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};
const wrap = (ui: ReactElement) => (
  <SafeAreaProvider initialMetrics={metrics}>
    <ThemeProvider preference="light">{ui}</ThemeProvider>
  </SafeAreaProvider>
);

async function send(text: string) {
  await fireEvent.changeText(screen.getByLabelText('Your answer'), text);
  await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
}

describe('ConversationalSurvey', () => {
  it('asks the actual question, reads the answer back, and saves it only after confirmation', async () => {
    const onAnswersChange = jest.fn();
    await render(
      wrap(
        <ConversationalSurvey
          context={context}
          initialAnswers={{ shared: {}, instances: [] }}
          onAnswersChange={onAnswersChange}
          onComplete={jest.fn()}
        />,
      ),
    );
    expect(screen.getByText(/Hello! Let's complete the CHW household survey/)).toBeOnTheScreen();
    expect(screen.getByText('House Number ID / Door Number ID?')).toBeOnTheScreen();

    await send('ಎ ೧೦೨');
    expect(await screen.findByText('ಎ ೧೦೨')).toBeOnTheScreen();
    expect(screen.getByText(/I understood: A102\. Is that correct\?/)).toBeOnTheScreen();
    expect(onAnswersChange).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Yes, correct' }));
    expect(screen.getByText('Thank you. Family ID?')).toBeOnTheScreen();
    expect(onAnswersChange).toHaveBeenLastCalledWith({
      answers: { shared: { Q1: 'A102' }, instances: [] },
      position: { sectionId: 'household', instanceId: null },
    });
  });

  it('explains invalid answers, and supports change answer, repeat and go back', async () => {
    await render(
      wrap(
        <ConversationalSurvey
          context={context}
          initialAnswers={{ shared: { Q1: 'A1' }, instances: [] }}
          onAnswersChange={jest.fn()}
          onComplete={jest.fn()}
        />,
      ),
    );
    expect(
      screen.getByText("Welcome back. Let's continue the survey where we left off."),
    ).toBeOnTheScreen();
    await send('12x');
    expect(await screen.findByText('Use digits only. Please try again.')).toBeOnTheScreen();
    await send('42');
    await send('change answer');
    expect(screen.getByText('Okay, please give the answer again.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Repeat' }));
    expect(screen.getAllByText('Family ID?').length).toBeGreaterThan(1);
    await send('42');
    await send('yes');
    expect(screen.getByText('Thank you. Head of Family Name?')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Go back' }));
    expect(screen.getByText("Let's go back to the previous question.")).toBeOnTheScreen();
  });

  it('opens the date picker in the conversation for Q4', async () => {
    await render(
      wrap(
        <ConversationalSurvey
          context={context}
          initialAnswers={{ shared: { Q1: 'A1', Q2: '1', Q3: 'Ravi' }, instances: [] }}
          onAnswersChange={jest.fn()}
          onComplete={jest.fn()}
        />,
      ),
    );
    expect(screen.getByText('Date of Visit? Please pick the date below.')).toBeOnTheScreen();
    const { DateTimePickerAndroid } = jest.requireMock<{
      DateTimePickerAndroid: { open: jest.Mock };
    }>('@react-native-community/datetimepicker');
    await fireEvent.press(screen.getByRole('button', { name: 'Date of Visit' }));
    const { onChange } = DateTimePickerAndroid.open.mock.calls.at(-1)?.[0] as {
      onChange: (e: unknown, d: Date) => void;
    };
    await act(() => onChange({ type: 'set' }, new Date(2026, 0, 15)));
    expect(screen.getByText(/I understood: 2026-01-15/)).toBeOnTheScreen();
  });

  it('uses voice input and speaks replies when speech services are provided', async () => {
    const recognizer: SpeechRecognizer = {
      isAvailable: async () => true,
      listen: async () => 'A7',
      stop: jest.fn(),
    };
    const synthesizer = { speak: jest.fn(async () => undefined), stop: jest.fn() };
    await render(
      wrap(
        <ConversationalSurvey
          context={context}
          initialAnswers={{ shared: {}, instances: [] }}
          onAnswersChange={jest.fn()}
          onComplete={jest.fn()}
          recognizer={recognizer}
          synthesizer={synthesizer}
        />,
      ),
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'Speak' }));
    expect(await screen.findByText(/I understood: A7/)).toBeOnTheScreen();
    expect(synthesizer.speak).toHaveBeenCalledWith(
      expect.stringContaining('I understood: A7'),
      'en-IN',
    );
  });

  it('falls back to typing when voice is unavailable', async () => {
    const recognizer: SpeechRecognizer = {
      isAvailable: async () => false,
      listen: jest.fn(),
      stop: jest.fn(),
    };
    await render(
      wrap(
        <ConversationalSurvey
          context={context}
          initialAnswers={{ shared: {}, instances: [] }}
          onAnswersChange={jest.fn()}
          onComplete={jest.fn()}
          recognizer={recognizer}
        />,
      ),
    );
    expect(
      await screen.findByText(
        'Voice input is not available on this device right now. Please type your answers.',
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Speak' })).toBeNull();
  });

  it('shows the populated form at the end, allows correction, and completes only on confirmation', async () => {
    const onComplete = jest.fn(async () => undefined);
    await render(
      wrap(
        <ConversationalSurvey
          context={context}
          initialAnswers={almostDone}
          onAnswersChange={jest.fn()}
          onComplete={onComplete}
        />,
      ),
    );
    expect(screen.getByText('Village/Town Name?')).toBeOnTheScreen();
    await send('Hunsur town');
    await send('yes');

    expect(screen.getByText(/All applicable answers are filled in/)).toBeOnTheScreen();
    const review = () => within(screen.getByTestId('survey-review-shared'));
    expect(review().getByText('Hunsur town')).toBeOnTheScreen();
    expect(review().getByText('A102')).toBeOnTheScreen();
    expect(review().getByText('No / ಇಲ್ಲ')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Change Q1' }));
    expect(
      screen.getByText("Let's correct that. House Number ID / Door Number ID?"),
    ).toBeOnTheScreen();
    await send('B5');
    await send('yes');
    expect(review().getByText('B5')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Confirm all answers' }));
    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    expect(onComplete).toHaveBeenCalledWith(
      expect.objectContaining({ shared: expect.objectContaining({ Q1: 'B5', Q8: 'Hunsur town' }) }),
    );
    expect(await screen.findByText('All answers are confirmed. Thank you!')).toBeOnTheScreen();
  });

  it('keeps answers and reports when completing fails', async () => {
    const onComplete = jest.fn(async () => {
      throw new Error('disk full');
    });
    await render(
      wrap(
        <ConversationalSurvey
          context={context}
          initialAnswers={{ ...almostDone, shared: { ...almostDone.shared, Q8: 'Town' } }}
          onAnswersChange={jest.fn()}
          onComplete={onComplete}
        />,
      ),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Confirm all answers' }));
    expect(
      await screen.findByText(
        'The survey could not be completed. Your answers are kept; please try again.',
      ),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Confirm all answers' })).toBeOnTheScreen();
  });
});

describe('survey screen', () => {
  beforeEach(() => useAppStore.setState(useAppStore.getInitialState(), true));

  it('runs the conversation from the home screen without writing anything to the database', async () => {
    await renderRouter(
      { _layout: RootLayout, index: HomeScreen, survey: SurveyScreen },
      { initialUrl: '/' },
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'Start CHW survey' }));
    expect(await screen.findByText('House Number ID / Door Number ID?')).toBeOnTheScreen();
    await send('A9');
    await send('yes');
    expect(await screen.findByText('Thank you. Family ID?')).toBeOnTheScreen();
    await expect(questionnaireStore.listResponses()).resolves.toEqual([]);
  });
});
