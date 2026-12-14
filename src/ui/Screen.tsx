import type { ReactNode } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, View, type ScrollViewProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, space } from './theme';

/**
 * The background and padding every screen uses. `header` stays pinned above the scrolling
 * part (the Stats time frame); `scrollProps` reach the scroll view (the Feed watches scrolling).
 */
export function Screen({
  children,
  scroll = false,
  header,
  scrollProps,
}: {
  children: ReactNode;
  scroll?: boolean;
  header?: ReactNode;
  scrollProps?: Pick<ScrollViewProps, 'onScroll' | 'onLayout' | 'scrollEventThrottle'>;
}) {
  return (
    <SafeAreaView style={styles.safe}>
      {header ? <View style={styles.header}>{header}</View> : null}
      {scroll ? (
        <ScrollView
          contentContainerStyle={styles.content}
          // Buttons work with the keyboard open, and you can scroll to reach them: the
          // scroll area grows by the keyboard's height instead of hiding content behind it.
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          {...scrollProps}
        >
          {children}
        </ScrollView>
      ) : (
        // Tapping anywhere outside a text box closes the keyboard.
        <Pressable style={[styles.content, styles.fill]} onPress={Keyboard.dismiss} accessible={false}>
          {children}
        </Pressable>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: {
    paddingHorizontal: space.md,
    paddingTop: space.md,
    paddingBottom: space.sm,
    gap: space.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.background,
  },
  content: { padding: space.md, gap: space.md },
  fill: { flex: 1 },
});
