import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { formatMoney } from '../../lib/money';
import { SectionTitle } from '../../ui/Card';
import { Pill } from '../../ui/Pill';
import { promptMoney } from '../../ui/promptMoney';
import { ScoreBoard, type ScoreBoardRow } from '../../ui/ScoreBoard';
import { colors, radius, space } from '../../ui/theme';
import { bankNow, PAID_BY, paidByLabel, type PaidBy } from './bank';
import type { PlayerTab } from './data';
import type { PokerSummary } from './summary';

/** Asks for the bank's starting cash, or whether to change or remove it once it's set. */
export function changeStartingCash(floatCents: number | null, currency: string, onSetFloat: (cents: number | null) => Promise<unknown>) {
  async function edit() {
    const cents = await promptMoney(
      'Starting cash',
      'What was in the box before anyone bought in. Enter 0 if it was empty.',
      floatCents ?? undefined,
    );
    if (cents !== null) await onSetFloat(cents);
  }
  if (floatCents === null) {
    void edit();
    return;
  }
  Alert.alert('Starting cash', formatMoney(floatCents, currency), [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Change', onPress: () => void edit() },
    { text: 'Remove', style: 'destructive', onPress: () => void onSetFloat(null) },
  ]);
}

/**
 * The bank, for whoever runs the session and nobody else: what should be in the box right
 * now and who owes. What was bought in and paid out each way (cash, payment app, credit) is
 * a tap away while the session is live, and always there once it's over. It never goes on a
 * shared picture or a post.
 */
export function BankCard({
  summary,
  floatCents,
  appPayouts,
  tabs,
  ended = false,
  onOpenDebts,
  accepted,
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
  /** Opens the group's debts, once the night is over. */
  onOpenDebts?(): void;
  /** The ways of paying this session accepts. */
  accepted: readonly PaidBy[];
  currency: string;
  /** Saves the starting cash (null forgets it). */
  onSetFloat(cents: number | null): Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  const detailed = ended || open;
  const bank = bankNow(summary, floatCents, appPayouts, tabs);
  // One the host doesn't accept still shows if money moved that way, so the columns add up.
  const flows = PAID_BY.map((p) => bank.flows[p]).filter((f) => accepted.includes(f.by) || f.inCents > 0 || f.outCents > 0);
  const unmarked = bank.unmarkedIn + bank.unmarkedOut;
  const money = (cents: number) => formatMoney(cents, currency);
  const owes: ScoreBoardRow[] = bank.owes.map((o) => ({
    label: `${o.line.player.display_name} ${ended ? 'left owing' : 'owes'}`,
    value: money(o.cents),
    tone: 'gold',
  }));

  return (
    <>
      <SectionTitle>The bank</SectionTitle>
      <View style={styles.card}>
        <View style={styles.top}>
          <View style={styles.flex}>
            <Text style={styles.label}>Should be in the box</Text>
            <Text style={styles.big}>{bank.inBox === null ? '–' : money(bank.inBox)}</Text>
          </View>
          {floatCents === null || ended ? (
            <Pill
              title={floatCents === null ? 'Set starting cash' : 'Starting cash'}
              primary={floatCents === null}
              onPress={() => changeStartingCash(floatCents, currency, onSetFloat)}
            />
          ) : null}
        </View>
        {ended ? null : <ScoreBoardIfAny rows={owes} />}
        {ended ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cash, app and credit"
            accessibilityState={{ expanded: open }}
            onPress={() => setOpen((o) => !o)}
            style={({ pressed }) => [styles.more, pressed && styles.pressed]}
          >
            <Text style={[styles.moreText, styles.flex]}>Cash, app and credit</Text>
            <Text style={styles.moreHint}>{open ? 'Hide' : 'See all'}</Text>
          </Pressable>
        )}
        {detailed ? (
          <>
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
            <ScoreBoardIfAny
              rows={[
                ...(floatCents !== null ? [{ label: 'Started with', value: money(floatCents) }] : []),
                ...(ended ? owes : []),
                ...(bank.olderDebts > 0 ? [{ label: 'Kept for older debts', value: money(bank.olderDebts) }] : []),
              ]}
            />
            {bank.flows.owed.outCents > 0 ? <Text style={styles.note}>For Credit, paid out is what was taken off cash-outs.</Text> : null}
            {unmarked > 0 ? <Text style={styles.note}>{`${money(unmarked)} isn't marked, so it's counted as cash.`}</Text> : null}
          </>
        ) : null}
        {onOpenDebts && ended && bank.owes.length > 0 ? <Pill title="See debts" onPress={onOpenDebts} /> : null}
        <Text style={styles.note}>Only the host and co-hosts see this.</Text>
      </View>
    </>
  );
}

/** An empty score board would still draw its dark strip. */
function ScoreBoardIfAny({ rows }: { rows: ScoreBoardRow[] }) {
  return rows.length > 0 ? <ScoreBoard rows={rows} /> : null;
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
  more: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.xs + 2 },
  moreText: { color: colors.text, fontSize: 15, fontWeight: '600' },
  moreHint: { color: colors.accent, fontSize: 15, fontWeight: '600' },
  pressed: { opacity: 0.6 },
  note: { color: colors.muted, fontSize: 13 },
});
