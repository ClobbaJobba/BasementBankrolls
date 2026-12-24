import { Alert, StyleSheet, Text, View } from 'react-native';

import { formatMoney } from '../../lib/money';
import { SectionTitle } from '../../ui/Card';
import { Pill } from '../../ui/Pill';
import { promptMoney } from '../../ui/promptMoney';
import { ScoreBoard } from '../../ui/ScoreBoard';
import { colors, radius, space } from '../../ui/theme';
import { bankNow } from './bank';
import type { PokerSummary } from './summary';

/**
 * The bank, for whoever runs the session and nobody else: what it started with, what came
 * in and went out, what should be in the box right now, and who owes. It never goes on a
 * shared picture or a post.
 */
export function BankCard({
  summary,
  floatCents,
  currency,
  onSetFloat,
}: {
  summary: PokerSummary;
  floatCents: number | null;
  currency: string;
  /** Saves the starting cash (null forgets it). */
  onSetFloat(cents: number | null): Promise<unknown>;
}) {
  const bank = bankNow(summary, floatCents);
  const money = (cents: number) => formatMoney(cents, currency);

  async function edit() {
    const cents = await promptMoney('Starting cash', "What was in the box before anyone bought in. Enter 0 if it was empty.", floatCents ?? undefined);
    if (cents !== null) await onSetFloat(cents);
  }
  const change = () =>
    floatCents === null
      ? void edit()
      : Alert.alert('Starting cash', money(floatCents), [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Change', onPress: () => void edit() },
          { text: 'Remove', style: 'destructive', onPress: () => void onSetFloat(null) },
        ]);

  return (
    <>
      <SectionTitle>The bank</SectionTitle>
      <View style={styles.card}>
        <View style={styles.top}>
          <View style={styles.flex}>
            <Text style={styles.label}>Should be in the box</Text>
            <Text style={styles.big}>{bank.inBox === null ? '–' : money(bank.inBox)}</Text>
          </View>
          <Pill title={floatCents === null ? 'Set starting cash' : 'Starting cash'} primary={floatCents === null} onPress={change} />
        </View>
        <ScoreBoard
          rows={[
            ...(floatCents !== null ? [{ label: 'Started with', value: money(floatCents) }] : []),
            { label: 'Cash buy-ins', value: money(bank.cashIn) },
            { label: 'Paid out', value: money(bank.paidOut) },
            ...(bank.appIn > 0 ? [{ label: 'Paid by app', value: money(bank.appIn) }] : []),
            ...bank.owes.map((o) => ({ label: `${o.line.player.display_name} owes`, value: money(o.cents), tone: 'gold' as const })),
          ]}
        />
        {bank.unmarked > 0 ? <Text style={styles.note}>{`${money(bank.unmarked)} of buy-ins isn't marked, so it's counted as cash.`}</Text> : null}
        <Text style={styles.note}>Cash-outs are counted as paid from the box. Only you and your co-hosts see this.</Text>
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
  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  label: { color: colors.muted, fontSize: 14 },
  big: { color: colors.accent, fontSize: 28, fontWeight: '800', fontVariant: ['tabular-nums'] },
  note: { color: colors.muted, fontSize: 13 },
});
