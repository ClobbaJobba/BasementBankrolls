import { Pressable, StyleSheet, Text } from 'react-native';

import { colors, space } from '../../ui/theme';

/** The top of a card on a group's page: a small gold heading with something grey on the right, and a chevron when it opens something. */
export function CardHead({ title, right, onPress, label }: { title: string; right?: string | null; onPress?: () => void; label?: string }) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'header'}
      accessibilityLabel={onPress ? label : undefined}
      disabled={!onPress}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.head, pressed && styles.pressed]}
    >
      <Text style={styles.heading}>{title}</Text>
      <Text style={styles.when}>{[right, onPress ? '›' : null].filter(Boolean).join('  ')}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: space.sm },
  pressed: { opacity: 0.6 },
  heading: { color: colors.accent, fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6 },
  when: { color: colors.muted, fontSize: 14, flexShrink: 1 },
});
