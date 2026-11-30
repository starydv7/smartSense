import { fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { renderWithProviders } from '../../testing/renderWithProviders';
import { Button, ErrorBoundary, ErrorView, LoadingState, Text } from '../index';

describe('LoadingState', () => {
  it('announces progress with an optional message', async () => {
    await renderWithProviders(<LoadingState message="Starting SmartSense" />);
    expect(screen.getByRole('progressbar', { name: 'Starting SmartSense' })).toBeBusy();
    expect(screen.getByText('Starting SmartSense')).toBeOnTheScreen();
  });
});

describe('ErrorView', () => {
  it('shows a friendly message and an optional retry action', async () => {
    const onRetry = jest.fn();
    await renderWithProviders(<ErrorView message="Please try again." onRetry={onRetry} />);
    expect(screen.getByRole('header', { name: 'Something went wrong' })).toBeOnTheScreen();
    expect(screen.getByRole('alert')).toHaveTextContent('Please try again.');
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('omits the retry button when no handler is given', async () => {
    await renderWithProviders(<ErrorView message="Unavailable." />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('ErrorBoundary', () => {
  // React logs caught render errors to console.error; silence that expected noise.
  beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  function Bomb({ explode }: { explode: boolean }) {
    if (explode) throw new Error('Render failed');
    return <Text>Recovered</Text>;
  }

  function Harness({ onError }: { onError: (error: Error) => void }) {
    const [explode, setExplode] = useState(true);
    return (
      <ErrorBoundary
        onError={onError}
        fallback={({ error, reset }) => (
          <Button
            title={`Reset after: ${error.message}`}
            onPress={() => {
              setExplode(false);
              reset();
            }}
          />
        )}
      >
        <Bomb explode={explode} />
      </ErrorBoundary>
    );
  }

  it('renders the fallback, reports the error, and recovers on reset', async () => {
    const onError = jest.fn();
    await renderWithProviders(<Harness onError={onError} />);

    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0]?.[0]).toEqual(new Error('Render failed'));

    await fireEvent.press(screen.getByRole('button', { name: 'Reset after: Render failed' }));
    expect(screen.getByText('Recovered')).toBeOnTheScreen();
  });
});
