import { StyleSheet, Text, View } from 'react-native';

import { formatMoney } from '../../lib/money';
import { SectionTitle } from '../../ui/Card';
import { Pill } from '../../ui/Pill';
import { colors, radius, space } from '../../ui/theme';
import { bankNow, PAID_BY, paidByLabel, type MoneyWay } from './bank';
import type { PlayerTab } from './data';
import type { PokerSummary } from './summary';

/**
 * The bank, for whoever runs the session and nobody else: what was bought in and paid out each
 * way, cash, payment app and credit (Lucas, 2026-12-26: just those three). It never goes on a
 * shared picture or a post.
 */
export function BankCard({
  summary,
  appPayouts,
  tabs,
  payable,
  onOpenDebts,
  currency,
}: {
  summary: PokerSummary;
  /** How much of each payout went by app, by player. */
  appPayouts: Record<string, number>;
  /** Each player's running tab with the bank. */
  tabs: Record<string, PlayerTab>;
  /** The ways this session takes and pays money. */
  payable: readonly MoneyWay[];
  /** Opens the group's debts, once the night is over. */
  onOpenDebts?(): void;
  currency: string;
}) {
  const bank = bankNow(summary, appPayouts, tabs, payable);
  const money = (cents: number) => formatMoney(cents, currency);
  return (
    <>
      <SectionTitle>The bank</SectionTitle>
      <View style={styles.card}>
        <View style={styles.line}>
          <Text style={[styles.head, styles.flex]} />
          <Text style={[styles.head, styles.cell]}>Bought in</Text>
          <Text style={[styles.head, styles.cell]}>Paid out</Text>
        </View>
        {PAID_BY.map((p) => bank.flows[p]).map((f) => (
          <View
            key={f.by}
            accessible
            accessibilityLabel={`${paidByLabel(f.by)}: ${money(f.inCents)} bought in, ${money(f.outCents)} ${f.by === 'owed' ? 'taken off cash-outs' : 'paid out'}`}
            style={[styles.line, styles.divider]}
          >
            <Text style={[styles.name, styles.flex]}>{paidByLabel(f.by)}</Text>
            <Text style={[styles.value, styles.cell]}>{money(f.inCents)}</Text>
            <Text style={[styles.value, styles.cell]}>{money(f.outCents)}</Text>
          </View>
        ))}
        {bank.flows.owed.outCents > 0 ? <Text style={styles.note}>For Credit, paid out is what was taken off cash-outs.</Text> : null}
        {onOpenDebts && bank.owes.length > 0 ? <Pill title="See debts" onPress={onOpenDebts} /> : null}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  flex: { flex: 1 },
  line: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.sm },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  head: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  cell: { width: 92, textAlign: 'right' },
  name: { color: colors.text, fontSize: 15 },
  value: { color: colors.text, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  note: { color: colors.muted, fontSize: 13 },
});
