import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import { colors } from './theme';

/** A word in a page header, like Cancel or Save. Save is bold; while busy it shows a spinner. */
export function HeaderTextButton({ title, onPress, bold, busy }: { title: string; onPress(): void; bold?: boolean; busy?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ busy: !!busy }}
      onPress={busy ? undefined : onPress}
      hitSlop={10}
      style={({ pressed }) => pressed && styles.pressed}
    >
      {busy ? <ActivityIndicator color={colors.accent} /> : <Text style={[styles.text, bold && styles.bold]}>{title}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  text: { color: colors.accent, fontSize: 17 },
  bold: { fontWeight: '800' },
  pressed: { opacity: 0.6 },
});
