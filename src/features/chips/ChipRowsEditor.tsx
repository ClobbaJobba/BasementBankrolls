import { ActionSheetIOS, Pressable, StyleSheet, Text, View } from 'react-native';

import { CHIP_COLORS, chipColor } from '../../games/poker_cash/chips';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { TextField } from '../../ui/TextField';
import { colors, radius, space } from '../../ui/theme';
import { freeChipColors, sortChipRows, type ChipFormRow } from '../presets/presetForm';

/**
 * The chip colours of a preset or a saved chip stack: each colour's value and how many a
 * standard buy-in gets, with Remove and "Add a chip colour" (you pick the colour). Rows
 * are kept in order of value: they're re-sorted when you finish typing a value.
 */
export function ChipRowsEditor({
  rows,
  onChange,
  errorFor,
}: {
  rows: ChipFormRow[];
  onChange(rows: ChipFormRow[]): void;
  /** The problem to show under the chip at this index, if any. */
  errorFor?: (index: number) => string | null;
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

  return (
    <>
      {rows.map((row, index) => {
        const c = chipColor(row.color);
        const error = errorFor?.(index) ?? null;
        return (
          <Card key={row.color}>
            <View style={styles.chipHeader}>
              <Pressable
                onPress={() => pickColor(index)}
                accessibilityRole="button"
                accessibilityLabel={`${c.label} chip, change colour`}
                style={({ pressed }) => [styles.chipColor, pressed && styles.pressed]}
              >
                <View style={[styles.swatch, { backgroundColor: c.hex }]} />
                <Text style={styles.chipName}>{c.label}</Text>
              </Pressable>
              <Pressable
                onPress={() => onChange(rows.filter((_, i) => i !== index))}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${c.label.toLowerCase()} chip`}
                hitSlop={12}
              >
                <Text style={styles.remove}>Remove</Text>
              </Pressable>
            </View>
            <View style={styles.chipFields}>
              <View style={styles.chipField}>
                <TextField
                  label={`${c.label} value`}
                  value={row.value}
                  onChangeText={(t) => setChip(index, { value: t })}
                  onBlur={() => onChange(sortChipRows(rows))}
                  keyboardType="decimal-pad"
                  placeholder="0.25"
                />
              </View>
              <View style={styles.chipField}>
                <TextField
                  label="In standard stack"
                  value={row.standard}
                  onChangeText={(t) => setChip(index, { standard: t })}
                  keyboardType="number-pad"
                  placeholder="0"
                />
              </View>
            </View>
            {error ? <Text style={styles.error}>{error}</Text> : null}
          </Card>
        );
      })}
      {rows.length < CHIP_COLORS.length ? <Button title="Add a chip colour" variant="secondary" onPress={addChip} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  chipHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chipColor: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  swatch: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: colors.border },
  chipName: { color: colors.text, fontSize: 17, fontWeight: '700' },
  remove: { color: colors.danger, fontWeight: '600' },
  chipFields: { flexDirection: 'row', gap: space.sm },
  chipField: { flex: 1 },
  error: { color: colors.danger, fontSize: 14 },
  pressed: { opacity: 0.6, borderRadius: radius.sm },
});
