import * as ui from '../index';

describe('@smartsense/ui public API', () => {
  it('exposes components, theme utilities and tokens', () => {
    expect(Object.keys(ui).sort()).toEqual(
      [
        'Button',
        'Screen',
        'Text',
        'ThemeProvider',
        'darkColors',
        'darkTheme',
        'elevation',
        'fontWeights',
        'getTheme',
        'lightColors',
        'lightTheme',
        'palette',
        'radius',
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
