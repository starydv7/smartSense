import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  ScrollView,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { type Edge, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../theme/ThemeProvider';

export interface ScreenProps {
  readonly children: ReactNode;
  /** Wraps content in a `ScrollView`. Defaults to `false`. */
  readonly scrollable?: boolean;
  /** Applies the theme's standard horizontal and vertical padding. Defaults to `true`. */
  readonly padded?: boolean;
  /** Safe-area edges to inset. Defaults to all edges. */
  readonly edges?: readonly Edge[];
  readonly style?: StyleProp<ViewStyle>;
  readonly contentContainerStyle?: StyleProp<ViewStyle>;
  /** Shrinks content above the on-screen keyboard. Defaults to `true`. */
  readonly avoidKeyboard?: boolean;
  readonly testID?: string;
}

const allEdges: readonly Edge[] = ['top', 'right', 'bottom', 'left'];

/**
 * Top-level screen container: themed background, safe-area insets and
 * optional scrolling. Requires a `SafeAreaProvider` higher in the tree.
 */
export function Screen({
  children,
  scrollable = false,
  padded = true,
  edges = allEdges,
  style,
  contentContainerStyle,
  avoidKeyboard = true,
  testID,
}: ScreenProps) {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();

  const insetStyle: ViewStyle = {
    paddingTop: edges.includes('top') ? insets.top : 0,
    paddingRight: edges.includes('right') ? insets.right : 0,
    paddingBottom: edges.includes('bottom') ? insets.bottom : 0,
    paddingLeft: edges.includes('left') ? insets.left : 0,
  };
  const paddingStyle: ViewStyle | null = padded
    ? { paddingHorizontal: spacing.xl, paddingVertical: spacing.xl }
    : null;

  const content = scrollable ? (
    <ScrollView
      contentContainerStyle={[styles.grow, paddingStyle, contentContainerStyle]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.grow, paddingStyle, contentContainerStyle]}>{children}</View>
  );

  return (
    <View
      testID={testID}
      style={[styles.root, { backgroundColor: colors.background }, insetStyle, style]}
    >
      {avoidKeyboard ? (
        <KeyboardAvoidingView behavior="padding" style={styles.root}>
          {content}
        </KeyboardAvoidingView>
      ) : (
        content
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  grow: { flexGrow: 1 },
});
