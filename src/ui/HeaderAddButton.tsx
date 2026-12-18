import { Pressable, StyleSheet, Text } from 'react-native';

import { colors } from './theme';

/** The gold + in a page header for the page's main action (e.g. Add a preset), matching the tabs' top bar. */
export function HeaderAddButton({ label, onPress }: { label: string; onPress(): void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <Text style={styles.glyph}>+</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7 },
  glyph: { color: colors.background, fontSize: 24, lineHeight: 26, fontWeight: '800' },
});
