import { ActionSheetIOS, Pressable, StyleSheet, Text, View } from 'react-native';

import { CHIP_COLORS, chipColor } from '../../games/poker_cash/chips';
import { TextField } from '../../ui/TextField';
import { colors, radius, space } from '../../ui/theme';
import { freeChipColors, sortChipRows, standardStackFromRows, type ChipFormRow } from './chipForm';

/**
 * The chip colours of a saved chip stack or a custom session stack, one compact row each:
 * the chip (tap to change colour), its value, how many a standard buy-in gets, and ✕, with
 * the standard stack's worth underneath and "Add a chip colour" (you pick the colour). Rows
 * are kept in order of value: they're re-sorted when you finish typing a value.
 */
export function ChipRowsEditor({
  rows,
  onChange,
  errorFor,
  formatTotal,
}: {
  rows: ChipFormRow[];
  onChange(rows: ChipFormRow[]): void;
  /** The problem to show under the chip at this index, if any. */
  errorFor?: (index: number) => string | null;
  /** Shows the standard stack's worth under the rows, formatted like this. */
  formatTotal?: (cents: number) => string;
}) {
  const setChip = (index: number, patch: Partial<ChipFormRow>) => onChange(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  const addChip = () => {
    const free = freeChipColors(rows);
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Which colour?', options: [...free.map((c) => c.label), 'Cancel'], cancelButtonIndex: free.length },
      (i) => {
        if (i < free.length) onChange([...rows, { color: free[i].key, value: '', standard: '' }]);
      },
    );
  };
  const pickColor = (index: number) => {
    const free = CHIP_COLORS.filter((c) => c.key === rows[index].color || !rows.some((r) => r.color === c.key));
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Chip colour', options: [...free.map((c) => c.label), 'Cancel'], cancelButtonIndex: free.length },
      (i) => {
        if (i < free.length) setChip(index, { color: free[i].key });
      },
    );
  };

  const total = standardStackFromRows(rows);
  return (
    <>
      {rows.length > 0 ? (
        <View style={styles.card}>
          {rows.map((row, index) => {
            const c = chipColor(row.color);
            const error = errorFor?.(index) ?? null;
            return (
              <View key={row.color} style={[styles.item, index > 0 && styles.divider]}>
                <View style={styles.row}>
                  <Pressable
                    onPress={() => pickColor(index)}
                    accessibilityRole="button"
                    accessibilityLabel={`${c.label} chip, change colour`}
                    hitSlop={6}
                    style={({ pressed }) => [styles.chipColor, pressed && styles.pressed]}
                  >
                    <View style={[styles.chip, { backgroundColor: c.hex }]} />
                    <Text style={styles.chipName} numberOfLines={1}>{`${c.label} ▾`}</Text>
                  </Pressable>
                  <Text style={styles.unit}>$</Text>
                  <TextField
                    variant="inline"
                    label={`${c.label} value`}
                    value={row.value}
                    onChangeText={(t) => setChip(index, { value: t })}
                    onBlur={() => onChange(sortChipRows(rows))}
                    keyboardType="decimal-pad"
                    placeholder="0.25"
                  />
                  <Text style={styles.unit}>×</Text>
                  <TextField
                    variant="inline"
                    label="In standard stack"
                    value={row.standard}
                    onChangeText={(t) => setChip(index, { standard: t })}
                    keyboardType="number-pad"
                    placeholder="0"
                  />
                  <Pressable
                    onPress={() => onChange(rows.filter((_, i) => i !== index))}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${c.label.toLowerCase()} chip`}
                    hitSlop={10}
                  >
                    <Text style={styles.remove}>✕</Text>
                  </Pressable>
                </View>
                {error ? <Text style={styles.error}>{error}</Text> : null}
              </View>
            );
          })}
          {formatTotal && total !== undefined ? (
            <View style={styles.total}>
              <Text style={styles.totalLabel}>Standard stack</Text>
              <Text style={styles.totalValue}>{formatTotal(total)}</Text>
            </View>
          ) : null}
        </View>
      ) : null}
      {rows.length < CHIP_COLORS.length ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Add a chip colour" onPress={addChip} style={({ pressed }) => [styles.add, pressed && styles.pressed]}>
          <Text style={styles.addText}>+ Add a chip colour</Text>
        </Pressable>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space.sm + 4,
    paddingVertical: space.xs,
  },
  item: { paddingVertical: space.sm, gap: 4 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 2 },
  chipColor: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 2, width: 96 },
  chip: { width: 30, height: 30, borderRadius: 15, borderWidth: 3, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.6)' },
  chipName: { color: colors.muted, fontSize: 13, fontWeight: '600', flexShrink: 1 },
  unit: { color: colors.muted, fontSize: 14 },
  remove: { color: colors.muted, fontSize: 17, paddingLeft: 2 },
  error: { color: colors.loss, fontSize: 13 },
  total: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: colors.background,
    borderRadius: radius.sm,
    paddingHorizontal: space.sm + 4,
    paddingVertical: space.sm + 2,
    marginVertical: space.sm,
  },
  totalLabel: { color: colors.text, fontSize: 15 },
  totalValue: { color: colors.accent, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  add: { borderWidth: 1, borderStyle: 'dashed', borderColor: '#3A5143', borderRadius: radius.md, alignItems: 'center', paddingVertical: space.sm + 4 },
  addText: { color: colors.accent, fontSize: 15, fontWeight: '700' },
  pressed: { opacity: 0.6 },
});
