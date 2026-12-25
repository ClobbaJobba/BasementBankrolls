import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, space } from './theme';

export interface SettingRow {
  label: string;
  /** What it's set to now, in grey on the right. */
  value?: string;
  onPress(): void;
}

/** A card of settings, one per line: the name, what it's set to, and an arrow. Tapping one opens it. */
export function SettingRows({ rows }: { rows: SettingRow[] }) {
  return (
    <View style={styles.card}>
      {rows.map((r, i) => (
        <Pressable
          key={r.label}
          accessibilityRole="button"
          accessibilityLabel={r.value ? `${r.label}, ${r.value}` : r.label}
          onPress={r.onPress}
          style={({ pressed }) => [styles.row, i > 0 && styles.divider, pressed && styles.pressed]}
        >
          <Text style={styles.label}>{r.label}</Text>
          {r.value ? <Text style={styles.value}>{r.value}</Text> : null}
          <Text style={styles.chevron}>›</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm + 6 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  pressed: { opacity: 0.6 },
  label: { flexGrow: 1, color: colors.text, fontSize: 16, fontWeight: '600' },
  value: { flexShrink: 1, color: colors.muted, fontSize: 15, textAlign: 'right' },
  chevron: { color: colors.muted, fontSize: 20 },
});
