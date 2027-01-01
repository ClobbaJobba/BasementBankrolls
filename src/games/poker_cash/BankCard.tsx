import { StyleSheet, Text, View } from 'react-native';

import { formatMoney } from '../../lib/money';
import { SectionTitle } from '../../ui/Card';
import { Pill } from '../../ui/Pill';
import { ScoreBoard } from '../../ui/ScoreBoard';
import { colors, radius, space } from '../../ui/theme';
import { bankNow } from './bank';
import type { PlayerTab } from './data';
import type { PokerSummary } from './summary';

/**
 * The bank, for whoever runs the session and nobody else: what was paid in and paid out, then
 * who owes it and who it still has to pay (Lucas, 2027-01-01: simply what people owe, not how
 * they paid). It never goes on a shared picture or a post.
 */
export function BankCard({
  summary,
  paidOut,
  tabs,
  onOpenDebts,
  currency,
}: {
  summary: PokerSummary;
  /** The players whose payout is marked as paid. */
  paidOut: readonly string[];
  /** Each player's running tab with the bank. */
  tabs: Record<string, PlayerTab>;
  /** Opens the group's debts, once the night is over. */
  onOpenDebts?(): void;
  currency: string;
}) {
  const bank = bankNow(summary, paidOut, tabs);
  const money = (cents: number) => formatMoney(cents, currency);
  const rows = (list: typeof bank.owes) => list.map((o) => ({ label: o.line.player.display_name, value: money(o.cents), tone: 'gold' as const }));
  return (
    <>
      <SectionTitle>The bank</SectionTitle>
      <View style={styles.card}>
        <ScoreBoard
          rows={[
            { label: 'Paid in', value: money(bank.inCents) },
            { label: 'Paid out', value: money(bank.outCents) },
          ]}
        />
        {bank.owes.length > 0 ? (
          <>
            <Text style={styles.head}>Owes the bank</Text>
            <ScoreBoard rows={rows(bank.owes)} />
          </>
        ) : (
          <Text style={styles.note}>Nobody owes the bank for this game.</Text>
        )}
        {bank.toPay.length > 0 ? (
          <>
            <Text style={styles.head}>Still to pay out</Text>
            <ScoreBoard rows={rows(bank.toPay)} />
          </>
        ) : null}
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
  head: { color: colors.muted, fontSize: 13, fontWeight: '700', marginTop: space.sm },
  note: { color: colors.muted, fontSize: 13.5 },
});
