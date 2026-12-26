import { StyleSheet, Text, View } from 'react-native';

import { formatMoney } from '../../lib/money';
import { Card } from '../../ui/Card';
import { colors, space } from '../../ui/theme';
import { chipColor, colourMismatches, type ChipLedger } from './chips';

/**
 * The pot by colour: for each chip colour, how many were bought in, how many cashed out,
 * and how many are still out on the table. Once everyone has cashed out, any colour that
 * doesn't come back to zero is called out, so a miscount shows as "2 red too many" instead
 * of a money difference.
 */
export function ChipLedgerCard({ ledger, allCashedOut, currency }: { ledger: ChipLedger; allCashedOut: boolean; currency: string }) {
  const mismatches = allCashedOut && ledger.typedBuyIns === 0 && ledger.typedCashOuts === 0 ? colourMismatches(ledger) : [];
  // What the chips left are worth, from the counts above it.
  const worth = formatMoney(ledger.colours.reduce((sum, c) => sum + c.left * c.chip.valueCents, 0), currency);
  const typed = ledger.typedBuyIns + ledger.typedCashOuts;
  return (
    <Card>
      <Text style={styles.title} accessibilityRole="header">
        Chips in the pot
      </Text>
      <View style={styles.headRow}>
        <Text style={[styles.head, styles.colour]}>Colour</Text>
        <Text style={styles.head}>In</Text>
        <Text style={styles.head}>Out</Text>
        <Text style={styles.head}>Left</Text>
      </View>
      {ledger.colours.map((c, i) => {
        const { label, hex } = chipColor(c.chip.color);
        const off = allCashedOut && c.left !== 0;
        return (
          <View
            key={c.chip.color}
            style={[styles.row, i > 0 && styles.divider]}
            accessible
            accessibilityLabel={`${label}: ${c.in} in, ${c.out} out, ${c.left} left`}
          >
            <View style={[styles.colour, styles.name]}>
              <View style={[styles.dot, { backgroundColor: hex }]} />
              <Text style={styles.text}>{label}</Text>
            </View>
            <Text style={styles.num}>{c.in}</Text>
            <Text style={styles.num}>{c.out}</Text>
            <Text style={[styles.num, styles.left, c.left < 0 && styles.bad, off && styles.bad]}>{c.left}</Text>
          </View>
        );
      })}
      <View style={[styles.row, styles.divider]} accessible accessibilityLabel={`Total value left: ${worth}`}>
        <Text style={[styles.text, styles.total]}>Total value left</Text>
        <Text style={[styles.text, styles.left]}>{worth}</Text>
      </View>
      {mismatches.length > 0 ? (
        <Text style={styles.warning} accessibilityRole="alert">
          {`Chips don't match by colour: ${mismatches.join(', ')}. Recount those colours.`}
        </Text>
      ) : null}
      {typed > 0 ? (
        <Text style={styles.note}>
          {`${typed} ${typed === 1 ? 'amount was' : 'amounts were'} typed instead of counted, so ${typed === 1 ? "it isn't" : "they aren't"} in these numbers.`}
        </Text>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.text, fontSize: 17, fontWeight: '700', marginBottom: space.sm },
  headRow: { flexDirection: 'row', alignItems: 'center', paddingBottom: space.xs },
  head: { flex: 1, color: colors.muted, fontSize: 12, fontWeight: '700', textAlign: 'right', textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.sm },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  colour: { flex: 2, textAlign: 'left' },
  name: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dot: { width: 18, height: 18, borderRadius: 9, borderWidth: 1, borderColor: colors.border },
  text: { color: colors.text, fontSize: 15 },
  num: { flex: 1, color: colors.text, fontSize: 15, textAlign: 'right', fontVariant: ['tabular-nums'] },
  left: { fontWeight: '700', color: colors.accent },
  total: { flex: 1, fontWeight: '700' },
  bad: { color: colors.loss },
  warning: { color: colors.loss, fontSize: 14, fontWeight: '600', marginTop: space.sm },
  note: { color: colors.muted, fontSize: 13, marginTop: space.sm },
});
