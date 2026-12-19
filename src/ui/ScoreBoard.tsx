import { StyleSheet, Text, View } from 'react-native';

import { colors, radius, space } from './theme';

export interface ScoreBoardRow {
  label: string;
  value: string;
  /** Colours the value: green for a win, red for a loss, gold to make it stand out. */
  tone?: 'win' | 'loss' | 'gold';
}

const toneColor = { win: colors.win, loss: colors.loss, gold: colors.accent } as const;

/** Label-and-value rows on a dark strip inside a card, like the Stats and group heroes. */
export function ScoreBoard({ rows }: { rows: ScoreBoardRow[] }) {
  return (
    <View style={styles.board}>
      {rows.map((r, i) => (
        <View key={r.label} style={[styles.row, i > 0 && styles.divider]}>
          <Text style={styles.label}>{r.label}</Text>
          <Text style={[styles.value, r.tone ? { color: toneColor[r.tone] } : null]}>{r.value}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  board: { borderRadius: radius.sm, backgroundColor: colors.background, paddingHorizontal: space.sm + 2, paddingVertical: space.xs },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md, paddingVertical: space.sm },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  label: { color: colors.text, fontSize: 15 },
  value: { color: colors.text, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'], flexShrink: 1, textAlign: 'right' },
});
