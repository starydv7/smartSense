# @smartsense/ui

Reusable React Native components and design tokens for SmartSense. No third-party UI framework is
used; components are built on React Native primitives.

## Components

| Component | Purpose                                                                      |
| --------- | ---------------------------------------------------------------------------- |
| `Text`    | Themed text with type-scale variants and semantic colors.                    |
| `Button`  | Accessible button with `primary`, `secondary`, `ghost` variants and loading. |
| `Screen`  | Screen container with themed background, safe-area insets, optional scroll.  |

## Usage

Wrap the app once in `SafeAreaProvider` (from `react-native-safe-area-context`) and `ThemeProvider`:

```tsx
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Button, Screen, Text, ThemeProvider } from '@smartsense/ui';

export function Example() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <Screen>
          <Text variant="title">Hello</Text>
          <Button title="Continue" onPress={() => {}} />
        </Screen>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
```

`ThemeProvider` follows the system color scheme by default. Pass `colorScheme="light" | "dark"` to
force one, or `theme` to supply a custom `Theme`.

## Design tokens

`palette`, `lightColors`/`darkColors`, `typography`, `fontWeights`, `spacing`, `radius` and
`elevation` are exported for direct use. Prefer `useTheme()` inside components so dark mode works.

Peer dependencies: `react`, `react-native`, `react-native-safe-area-context`.
