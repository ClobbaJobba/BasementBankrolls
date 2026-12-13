import type { ReactNode } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, space } from './theme';

/** The background and padding every screen uses. */
export function Screen({ children, scroll = false }: { children: ReactNode; scroll?: boolean }) {
  return (
    <SafeAreaView style={styles.safe}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={styles.content}
          // Buttons work with the keyboard open, and you can scroll to reach them: the
          // scroll area grows by the keyboard's height instead of hiding content behind it.
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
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
  content: { padding: space.md, gap: space.md },
  fill: { flex: 1 },
});
