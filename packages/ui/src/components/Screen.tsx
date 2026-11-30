import type { ReactNode } from 'react';
import { ScrollView, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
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

  return (
    <View
      testID={testID}
      style={[styles.root, { backgroundColor: colors.background }, insetStyle, style]}
    >
      {scrollable ? (
        <ScrollView
          contentContainerStyle={[styles.grow, paddingStyle, contentContainerStyle]}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.grow, paddingStyle, contentContainerStyle]}>{children}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  grow: { flexGrow: 1 },
});
