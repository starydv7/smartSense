import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { Button, darkTheme, lightTheme, Screen, Text, ThemeProvider } from '../index';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 24, left: 0, right: 0, bottom: 16 },
};

function renderWithProviders(ui: ReactElement, colorScheme: 'light' | 'dark' = 'light') {
  return render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ThemeProvider colorScheme={colorScheme}>{ui}</ThemeProvider>
    </SafeAreaProvider>,
  );
}

describe('Text', () => {
  it('renders children with the variant style and theme color', async () => {
    await renderWithProviders(<Text variant="title">SmartSense</Text>);
    const node = screen.getByText('SmartSense');
    expect(node).toHaveStyle({ fontSize: 26, color: lightTheme.colors.textPrimary });
  });

  it('marks heading variants as headers for accessibility', async () => {
    await renderWithProviders(<Text variant="heading">Section</Text>);
    expect(screen.getByRole('header', { name: 'Section' })).toBeOnTheScreen();
  });

  it('uses dark theme colors when requested', async () => {
    await renderWithProviders(<Text>Dark</Text>, 'dark');
    expect(screen.getByText('Dark')).toHaveStyle({ color: darkTheme.colors.textPrimary });
  });
});

describe('Button', () => {
  it('calls onPress when pressed', async () => {
    const onPress = jest.fn();
    await renderWithProviders(<Button title="Continue" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('does not call onPress when disabled', async () => {
    const onPress = jest.fn();
    await renderWithProviders(<Button title="Disabled" onPress={onPress} disabled />);
    const button = screen.getByRole('button', { name: 'Disabled' });
    expect(button).toBeDisabled();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('shows a loading indicator and reports busy state', async () => {
    await renderWithProviders(<Button title="Saving" loading />);
    expect(screen.getByTestId('button-loading-indicator')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Saving' })).toBeBusy();
  });
});

describe('Screen', () => {
  it('renders children inside a themed, safe-area aware container', async () => {
    await renderWithProviders(
      <Screen testID="screen">
        <Text>Content</Text>
      </Screen>,
    );
    expect(screen.getByText('Content')).toBeOnTheScreen();
    expect(screen.getByTestId('screen')).toHaveStyle({
      backgroundColor: lightTheme.colors.background,
      paddingTop: 24,
      paddingBottom: 16,
    });
  });

  it('supports scrollable content', async () => {
    await renderWithProviders(
      <Screen scrollable>
        <Text>Scrollable</Text>
      </Screen>,
    );
    expect(screen.getByText('Scrollable')).toBeOnTheScreen();
  });
});
