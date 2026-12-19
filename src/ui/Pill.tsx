import { Pressable, StyleSheet, Text } from 'react-native';

import { colors, radius } from './theme';

/** A small button for a row, like Follow, Accept, Add or ✕. Gold when primary, outlined otherwise. */
export function Pill({
  title,
  primary,
  busy = false,
  onPress,
  label,
}: {
  title: string;
  primary?: boolean;
  busy?: boolean;
  onPress(): void;
  /** What a screen reader says, when the title alone isn't enough (e.g. "Dismiss Deep stack"). */
  label?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      accessibilityState={{ busy }}
      onPress={busy ? undefined : onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.pill, primary ? styles.primary : styles.outline, (pressed || busy) && styles.pressed]}
    >
      <Text style={[styles.text, primary && styles.textPrimary]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: radius.sm + 2, borderWidth: 1 },
  primary: { backgroundColor: colors.accent, borderColor: colors.accent },
  outline: { borderColor: colors.border },
  pressed: { opacity: 0.6 },
  text: { color: colors.text, fontSize: 14, fontWeight: '800' },
  textPrimary: { color: colors.background },
});
