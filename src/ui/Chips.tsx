import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, space } from './theme';

interface Props<T extends string> {
  label: string;
  options: readonly T[];
  value: T;
  onChange(value: T): void;
  format?: (value: T) => string;
  /** What a screen reader says for each chip, when the shown text is short (like "30D"). */
  describe?: (value: T) => string;
  /** Leave the label off the screen (it's still read out). */
  hideLabel?: boolean;
  /** Share one row equally instead of wrapping (for short lists that must fit across). */
  fill?: boolean;
  /** With fill: chips share the row by how long their text is, so every chip keeps the same text
   *  size (a longer "Custom" next to "7D") instead of shrinking the longer ones to fit. */
  byText?: boolean;
}

/** A row of pill buttons where exactly one is selected (like a segmented control). */
export function Chips<T extends string>({ label, options, value, onChange, format, describe, hideLabel, fill, byText }: Props<T>) {
  return (
    <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {hideLabel ? null : <Text style={styles.label}>{label}</Text>}
      <View style={[styles.row, fill && styles.fillRow]}>
        {options.map((o) => {
          const selected = o === value;
          return (
            <Pressable
              key={o}
              accessibilityRole="radio"
              accessibilityLabel={describe ? describe(o) : format ? format(o) : o}
              accessibilityState={{ selected }}
              onPress={() => onChange(o)}
              style={[styles.chip, fill && (byText ? styles.textChip : styles.fillChip), selected && styles.selected]}
            >
              <Text style={[styles.text, selected && styles.selectedText]} numberOfLines={1} adjustsFontSizeToFit={fill && !byText}>{format ? format(o) : o}</Text>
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
  fillRow: { flexWrap: 'nowrap' },
  fillChip: { flex: 1, paddingHorizontal: space.xs, alignItems: 'center' },
  textChip: { flexGrow: 1, flexBasis: 'auto', paddingHorizontal: space.sm, alignItems: 'center' },
  selected: { backgroundColor: colors.accent, borderColor: colors.accent },
  text: { color: colors.text, fontWeight: '600' },
  selectedText: { color: colors.background },
});
