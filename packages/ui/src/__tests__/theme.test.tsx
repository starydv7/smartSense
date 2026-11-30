import { render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';

import type { ThemePreference } from '@smartsense/types';

import { Text } from '../components/Text';
import { darkTheme, extendTheme, lightTheme } from '../theme/theme';
import { resolveColorScheme, ThemeProvider, useTheme } from '../theme/ThemeProvider';

function SchemeProbe() {
  const theme = useTheme();
  return <Text testID="probe">{theme.colorScheme}</Text>;
}

describe('resolveColorScheme', () => {
  it('uses explicit preferences and follows the system otherwise', () => {
    expect(resolveColorScheme('dark', 'light')).toBe('dark');
    expect(resolveColorScheme('light', 'dark')).toBe('light');
    expect(resolveColorScheme('system', 'dark')).toBe('dark');
    expect(resolveColorScheme('system', 'light')).toBe('light');
    expect(resolveColorScheme('system', null)).toBe('light');
  });
});

describe('ThemeProvider', () => {
  afterEach(() => jest.restoreAllMocks());

  it('falls back to the light theme outside a provider', async () => {
    await render(<SchemeProbe />);
    expect(screen.getByTestId('probe')).toHaveTextContent('light');
  });

  it('follows the system appearance when the preference is system', async () => {
    const spy = jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('dark');
    const view = await render(
      <ThemeProvider>
        <SchemeProbe />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('probe')).toHaveTextContent('dark');

    spy.mockReturnValue('light');
    await view.rerender(
      <ThemeProvider>
        <SchemeProbe />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('probe')).toHaveTextContent('light');
  });

  it('switches theme when the preference changes', async () => {
    jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('light');
    const tree = (preference: ThemePreference) => (
      <ThemeProvider preference={preference}>
        <SchemeProbe />
        <Text>Body</Text>
      </ThemeProvider>
    );
    const view = await render(tree('dark'));
    expect(screen.getByTestId('probe')).toHaveTextContent('dark');
    expect(screen.getByText('Body')).toHaveStyle({ color: darkTheme.colors.textPrimary });

    await view.rerender(tree('light'));
    expect(screen.getByTestId('probe')).toHaveTextContent('light');
    expect(screen.getByText('Body')).toHaveStyle({ color: lightTheme.colors.textPrimary });
  });

  it('applies application-specific themes', async () => {
    const brand = '#123456';
    const themes = {
      light: extendTheme(lightTheme, { colors: { textPrimary: brand } }),
      dark: darkTheme,
    };
    await render(
      <ThemeProvider preference="light" themes={themes}>
        <Text>Branded</Text>
      </ThemeProvider>,
    );
    expect(screen.getByText('Branded')).toHaveStyle({ color: brand });
  });
});

describe('extendTheme', () => {
  it('overrides colors without mutating the base theme', () => {
    const extended = extendTheme(lightTheme, { colors: { primary: '#000000' } });
    expect(extended.colors.primary).toBe('#000000');
    expect(extended.colors.background).toBe(lightTheme.colors.background);
    expect(extended.spacing).toBe(lightTheme.spacing);
    expect(lightTheme.colors.primary).not.toBe('#000000');
  });
});
