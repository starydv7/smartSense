import * as ui from '../index';

describe('@smartsense/ui public API', () => {
  it('exposes components, forms, theme utilities and tokens', () => {
    expect(Object.keys(ui).sort()).toEqual(
      [
        'Button',
        'Checkbox',
        'DateField',
        'fromIsoDate',
        'toIsoDate',
        'ErrorBoundary',
        'ErrorView',
        'FieldLabel',
        'FormField',
        'LoadingState',
        'NumberField',
        'PasswordField',
        'RadioGroup',
        'Screen',
        'Select',
        'Text',
        'TextField',
        'ThemeProvider',
        'ValidationMessage',
        'darkColors',
        'darkTheme',
        'elevation',
        'extendTheme',
        'fontWeights',
        'getTheme',
        'lightColors',
        'lightTheme',
        'palette',
        'radius',
        'resolveColorScheme',
        'sizes',
        'spacing',
        'typography',
        'useTheme',
      ].sort(),
    );
  });

  it('keeps light and dark themes structurally identical', () => {
    expect(Object.keys(ui.darkTheme.colors).sort()).toEqual(
      Object.keys(ui.lightTheme.colors).sort(),
    );
    expect(ui.getTheme('dark')).toBe(ui.darkTheme);
    expect(ui.getTheme('light')).toBe(ui.lightTheme);
  });
});
