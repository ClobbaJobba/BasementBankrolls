import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { CHIP_COLORS, chipColor, MAX_CHIP_COUNT } from '../../games/poker_cash/chips';
import { parseMoney } from '../../lib/money';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Screen } from '../../ui/Screen';
import { TextField } from '../../ui/TextField';
import { colors, space } from '../../ui/theme';

interface ToolRow {
  color: string;
  value: string;
  count: string;
}

const STARTING_ROWS: ToolRow[] = [
  { color: 'white', value: '0.25', count: '' },
  { color: 'red', value: '1.00', count: '' },
  { color: 'blue', value: '5.00', count: '' },
  { color: 'green', value: '25.00', count: '' },
  { color: 'black', value: '100.00', count: '' },
];

/** The tool isn't tied to a group, so amounts show without a currency, e.g. "1,250.50". */
export function formatAmount(cents: number): string {
  return new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100);
}

/** What one row is worth in cents, or 0 while its boxes can't be read. */
export function rowCents(row: Pick<ToolRow, 'value' | 'count'>): number {
  const value = parseMoney(row.value);
  const text = row.count.trim();
  const n = /^\d+$/.test(text) ? Math.min(Number(text), MAX_CHIP_COUNT) : 0;
  return value.ok ? value.cents * n : 0;
}

/**
 * Chip tool (route /chip-tool, from the side menu): a quick chip counter for any table.
 * Set what each colour is worth, count a stack, and see what it adds up to. Nothing is
 * saved; a game's own chips are set on its preset, and sessions count them for you.
 */
export function ChipToolScreen() {
  const [rows, setRows] = useState<ToolRow[]>(STARTING_ROWS);
  // Bumped by Clear counts, so the count boxes are rebuilt empty.
  const [round, setRound] = useState(0);
  const total = rows.reduce((sum, r) => sum + rowCents(r), 0);
  const setRow = (index: number, patch: Partial<ToolRow>) =>
    setRows((rs) => rs.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  const free = CHIP_COLORS.find((c) => !rows.some((r) => r.color === c.key));

  return (
    <Screen scroll>
      <Card>
        <Text style={styles.totalLabel}>Stack total</Text>
        <Text style={styles.total} accessibilityLiveRegion="polite" accessibilityLabel={`Stack total ${formatAmount(total)}`}>
          {formatAmount(total)}
        </Text>
      </Card>
      <Text style={styles.muted}>
        Count a stack with any chip values. To make a game count chips at buy-in and cash-out, set its chips on a preset.
      </Text>
      {rows.map((row, index) => {
        const c = chipColor(row.color);
        return (
          <Card key={row.color}>
            <View style={styles.header}>
              <View style={[styles.swatch, { backgroundColor: c.hex }]} />
              <Text style={styles.name}>{c.label}</Text>
              <Text style={styles.sub}>{formatAmount(rowCents(row))}</Text>
            </View>
            <View style={styles.fields}>
              <View style={styles.field}>
                <TextField
                  label={`${c.label} value`}
                  value={row.value}
                  onChangeText={(t) => setRow(index, { value: t })}
                  keyboardType="decimal-pad"
                />
              </View>
              <View style={styles.field}>
                <TextField
                  key={round}
                  label={`${c.label} count`}
                  value={row.count}
                  onChangeText={(t) => setRow(index, { count: t })}
                  keyboardType="number-pad"
                  placeholder="0"
                />
              </View>
            </View>
          </Card>
        );
      })}
      {free ? (
        <Button
          title="Add a colour"
          variant="secondary"
          onPress={() => setRows((rs) => [...rs, { color: free.key, value: '', count: '' }])}
        />
      ) : null}
      <Button
        title="Clear counts"
        variant="secondary"
        onPress={() => {
          setRows((rs) => rs.map((r) => ({ ...r, count: '' })));
          setRound((n) => n + 1);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  totalLabel: { color: colors.muted, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  total: { color: colors.accent, fontSize: 34, fontWeight: '800', textAlign: 'center', fontVariant: ['tabular-nums'] },
  muted: { color: colors.muted },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  swatch: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: colors.border },
  name: { color: colors.text, fontSize: 17, fontWeight: '700', flex: 1 },
  sub: { color: colors.muted, fontSize: 15, fontVariant: ['tabular-nums'] },
  fields: { flexDirection: 'row', gap: space.sm },
  field: { flex: 1 },
});
