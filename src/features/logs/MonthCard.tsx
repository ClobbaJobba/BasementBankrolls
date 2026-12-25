import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, radius, space } from '../../ui/theme';
import { monthSummary, type MonthSection } from './months';

/** A month of games: its name with the net and count, over a card of rows. */
export function MonthCard<T>({ month, children }: { month: MonthSection<T>; children: ReactNode }) {
  return (
    <View style={styles.month}>
      <View style={styles.head} accessibilityRole="header">
        <Text style={styles.title}>{month.title}</Text>
        <Text style={[styles.summary, month.netCents ? { color: month.netCents > 0 ? colors.win : colors.loss } : null]}>{monthSummary(month)}</Text>
      </View>
      <View style={styles.rows}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  month: { gap: space.sm },
  rows: {
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: space.xs },
  title: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  summary: { color: colors.muted, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
