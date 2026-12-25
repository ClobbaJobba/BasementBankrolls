import { HeaderShownContext } from 'expo-router/react-navigation';
import { useContext, type ReactNode } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, View, type ScrollViewProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, space } from './theme';

/**
 * The background and padding every screen uses. `header` stays pinned above the scrolling
 * part (the Stats time frame); `footer` stays pinned below it (a live session's End session);
 * `scrollProps` reach the scroll view (the Feed watches scrolling).
 */
export function Screen({
  children,
  scroll = false,
  header,
  footer,
  scrollProps,
}: {
  children: ReactNode;
  scroll?: boolean;
  header?: ReactNode;
  footer?: ReactNode;
  scrollProps?: Pick<ScrollViewProps, 'onScroll' | 'onLayout' | 'scrollEventThrottle'>;
}) {
  // Under a header (the tabs' top bar, or a stack header) the header already covers the
  // status bar, so padding the top again would leave a blank band below it.
  const underHeader = useContext(HeaderShownContext);
  return (
    <SafeAreaView style={styles.safe} edges={underHeader ? ['left', 'right', 'bottom'] : undefined}>
      {header ? <View style={styles.header}>{header}</View> : null}
      {scroll ? (
        <ScrollView
          contentContainerStyle={styles.content}
          // Buttons work with the keyboard open, and the scroll area grows by the keyboard's
          // height, so the box you're typing in isn't hidden behind it. A swipe either way
          // closes the keyboard (as in comments), which brings back whatever it covered.
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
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
      {footer ? <View style={styles.footer}>{footer}</View> : null}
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
  footer: {
    paddingHorizontal: space.md,
    paddingTop: space.sm,
    paddingBottom: space.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
  content: { padding: space.md, gap: space.md },
  fill: { flex: 1 },
});
