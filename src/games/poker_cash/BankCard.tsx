import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { formatMoney } from '../../lib/money';
import { SectionTitle } from '../../ui/Card';
import { Pill } from '../../ui/Pill';
import { promptMoney } from '../../ui/promptMoney';
import { ScoreBoard } from '../../ui/ScoreBoard';
import { colors, radius, space } from '../../ui/theme';
import { PaymentPicker } from './PaymentPicker';
import { bankNow, PAID_BY, paidByLabel, type PaidBy } from './bank';
import type { PlayerTab } from './data';
import type { PokerSummary } from './summary';

/**
 * The bank, for whoever runs the session and nobody else: what was bought in and paid out
 * each way (cash, payment app, owed), what it started with, what should be in the box right
 * now, and who owes. It never goes on a shared picture or a post.
 */
export function BankCard({
  summary,
  floatCents,
  appPayouts,
  tabs,
  ended = false,
  onOpenDebts,
  accepted,
  onSetAccepted,
  currency,
  onSetFloat,
}: {
  summary: PokerSummary;
  floatCents: number | null;
  /** How much of each payout went by app, by player. */
  appPayouts: Record<string, number>;
  /** Each player's running tab with the host. */
  tabs: Record<string, PlayerTab>;
  /** The night is over, so what's owed has moved to the group's debts. */
  ended?: boolean;
  /** Opens the group's debts and credit limits. Left out for a co-host, whose own page that isn't. */
  onOpenDebts?(): void;
  /** The ways of paying this session accepts. */
  accepted: readonly PaidBy[];
  /** Changes what's accepted. Left out when it can't be changed (a co-host, or once it's over). */
  onSetAccepted?(accepted: PaidBy[]): Promise<boolean>;
  currency: string;
  /** Saves the starting cash (null forgets it). */
  onSetFloat(cents: number | null): Promise<unknown>;
}) {
  const [saving, setSaving] = useState(false);
  const bank = bankNow(summary, floatCents, appPayouts, tabs);
  // One the host doesn't accept still shows if money moved that way, so the columns add up.
  const flows = PAID_BY.map((p) => bank.flows[p]).filter((f) => accepted.includes(f.by) || f.inCents > 0 || f.outCents > 0);
  const unmarked = bank.unmarkedIn + bank.unmarkedOut;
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
        <View style={styles.table}>
          <View style={styles.line}>
            <Text style={[styles.head, styles.flex]} />
            <Text style={[styles.head, styles.cell]}>Bought in</Text>
            <Text style={[styles.head, styles.cell]}>Paid out</Text>
          </View>
          {flows.map((f) => (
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
        </View>
        <ScoreBoard
          rows={[
            ...(floatCents !== null ? [{ label: 'Started with', value: money(floatCents) }] : []),
            ...bank.owes.map((o) => ({ label: `${o.line.player.display_name} ${ended ? 'left owing' : 'owes'}`, value: money(o.cents), tone: 'gold' as const })),
            ...(bank.olderDebts > 0 ? [{ label: 'Kept for older debts', value: money(bank.olderDebts) }] : []),
          ]}
        />
        {bank.flows.owed.outCents > 0 ? <Text style={styles.note}>For Owes it, paid out is what was taken off cash-outs.</Text> : null}
        {unmarked > 0 ? <Text style={styles.note}>{`${money(unmarked)} isn't marked, so it's counted as cash.`}</Text> : null}
        {onSetAccepted ? (
          <>
            <Text style={styles.head}>What you accept</Text>
            <PaymentPicker
              value={accepted}
              disabled={saving}
              onChange={(next) => {
                setSaving(true);
                void onSetAccepted(next).finally(() => setSaving(false));
              }}
            />
          </>
        ) : null}
        {onOpenDebts && (ended ? bank.owes.length > 0 : accepted.includes('owed')) ? (
          <Pill title={ended ? 'See debts' : 'Credit limits and debts'} onPress={onOpenDebts} />
        ) : null}
        <Text style={styles.note}>Only the host and co-hosts see this.</Text>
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
  table: { borderRadius: radius.sm, backgroundColor: colors.background, paddingHorizontal: space.sm + 2, paddingVertical: space.xs },
  line: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.sm },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  head: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  cell: { width: 92, textAlign: 'right' },
  name: { color: colors.text, fontSize: 15 },
  value: { color: colors.text, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  note: { color: colors.muted, fontSize: 13 },
});
