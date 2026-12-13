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
          keyboardShouldPersistTaps="handled"
          // Dragging the screen down closes the keyboard, like Messages.
          keyboardDismissMode="interactive"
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
