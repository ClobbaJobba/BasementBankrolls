import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, space } from './theme';

interface Props<T extends string> {
  label: string;
  options: readonly T[];
  value: T;
  onChange(value: T): void;
  format?: (value: T) => string;
}

/** A row of pill buttons where exactly one is selected (like a segmented control). */
export function Chips<T extends string>({ label, options, value, onChange, format }: Props<T>) {
  return (
    <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.row}>
        {options.map((o) => {
          const selected = o === value;
          return (
            <Pressable
              key={o}
              accessibilityRole="radio"
              accessibilityLabel={format ? format(o) : o}
              accessibilityState={{ selected }}
              onPress={() => onChange(o)}
              style={[styles.chip, selected && styles.selected]}
            >
              <Text style={[styles.text, selected && styles.selectedText]}>{format ? format(o) : o}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  label: { color: colors.muted, fontSize: 14, fontWeight: '600' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  selected: { backgroundColor: colors.accent, borderColor: colors.accent },
  text: { color: colors.text, fontWeight: '600' },
  selectedText: { color: colors.background },
});
