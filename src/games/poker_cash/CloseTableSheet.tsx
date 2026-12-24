import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { formatMoney } from '../../lib/money';
import { Button } from '../../ui/Button';
import { colors, radius, space } from '../../ui/theme';
import { cashOutWithDebt, owedOn, paidByLabel, type PaidBy } from './bank';
import { closePayouts, closeTally, tallyLine } from './closeTable';
import type { PokerPlayerLine } from './summary';

/**
 * Close the table: everyone's final chips on one screen, with how far off the buy-ins they
 * are updating as you type. Players who already cashed out are filled in. An empty box is
 * skipped, so that player stays in. Mount it only while it's open.
 */
export function CloseTableSheet({
  lines,
  currency,
  lockedId,
  past = {},
  payouts,
  onSave,
  onClose,
}: {
  lines: PokerPlayerLine[];
  currency: string;
  /** A co-host's own seat, once approved: only the host can change it. */
  lockedId?: string | null;
  /** What each player owes the host from past games. */
  past?: Record<string, number>;
  /** For a bank: the ways it pays out, what's marked so far (the part by app), and whose payout you can't mark. */
  payouts?: { payable: readonly PaidBy[]; marked: Record<string, number>; skipId?: string | null } | null;
  /** Saves everyone counted, and how much of each payout goes by app; false if it failed (after saying why). */
  onSave(counted: Record<string, number>, byApp: Record<string, number>): Promise<boolean>;
  onClose(): void;
}) {
  const [typed, setTyped] = useState<Record<string, string>>(() =>
    Object.fromEntries(lines.flatMap((l) => (l.cashOut === null ? [] : [[l.player.id, (l.cashOut / 100).toFixed(2)]]))),
  );
  // How each payout is going, where you've picked.
  const [how, setHow] = useState<Record<string, PaidBy>>({});
  const [busy, setBusy] = useState(false);
  const money = (cents: number) => formatMoney(cents, currency);
  const tally = closeTally(lines, typed);
  const done = tally.missing === 0 && tally.invalid.length === 0;

  async function save() {
    setBusy(true);
    const ok = await onSave(tally.counted, payouts ? closePayouts(lines, tally.counted, how, payouts) : {});
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={styles.sheet}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
          <Text style={styles.title} accessibilityRole="header">
            Close the table
          </Text>
          <Text style={styles.message}>Enter what everyone’s final chips are worth, 0 if they busted. Leave a box empty for anyone still playing.</Text>
          <View style={styles.card}>
            {lines.map((l, i) => {
              const { player } = l;
              const owed = owedOn(l.buyIns);
              const cents = tally.counted[player.id];
              const debt = owed > 0 && cents !== undefined ? cashOutWithDebt(cents, owed) : null;
              const locked = player.id === lockedId;
              const pay = cents === undefined ? 0 : cashOutWithDebt(cents, owed).pay;
              const marked = cents === l.cashOut ? payouts?.marked[player.id] : undefined;
              const picked = how[player.id] ?? (marked === undefined ? payouts?.payable[0] : marked === 0 ? 'cash' : marked >= pay ? 'app' : null);
              const choices = payouts && payouts.payable.length > 1 && pay > 0 && player.id !== payouts.skipId ? payouts.payable : [];
              return (
                <View key={player.id} style={[styles.row, i > 0 && styles.divider]}>
                  <View style={styles.flex}>
                    <Text style={styles.name}>{player.display_name}</Text>
                    <Text style={styles.detail}>
                      {`In for ${money(l.buyInTotal)}`}
                      {owed > 0 ? ` · owes ${money(owed)}` : ''}
                      {past[player.id] > 0 ? ` · ${money(past[player.id])} from past games` : ''}
                    </Text>
                    {debt ? (
                      <Text style={styles.debt}>{debt.stillOwes > 0 ? `Still owes ${money(debt.stillOwes)}` : `Pay ${money(debt.pay)}`}</Text>
                    ) : null}
                    {choices.length > 0 ? (
                      <View style={styles.choices}>
                        {choices.map((p) => (
                          <Pressable
                            key={p}
                            accessibilityRole="radio"
                            accessibilityLabel={`Pay ${player.display_name} by ${paidByLabel(p).toLowerCase()}`}
                            accessibilityState={{ checked: picked === p }}
                            onPress={() => setHow((v) => ({ ...v, [player.id]: p }))}
                            hitSlop={6}
                            style={[styles.choice, picked === p && styles.choiceOn]}
                          >
                            <Text style={[styles.choiceText, picked === p && styles.choiceTextOn]}>{paidByLabel(p)}</Text>
                          </Pressable>
                        ))}
                      </View>
                    ) : null}
                  </View>
                  <TextInput
                    value={typed[player.id] ?? ''}
                    onChangeText={(t) => setTyped((v) => ({ ...v, [player.id]: t }))}
                    editable={!locked}
                    keyboardType="decimal-pad"
                    selectTextOnFocus
                    placeholder="0.00"
                    placeholderTextColor={colors.muted}
                    accessibilityLabel={`${player.display_name}'s final chips`}
                    style={[styles.input, tally.invalid.includes(player.id) && styles.inputBad, locked && styles.locked]}
                  />
                </View>
              );
            })}
          </View>
          <Text
            accessibilityLiveRegion="polite"
            style={[styles.tally, done && (tally.difference === 0 ? styles.good : styles.bad)]}
          >
            {tallyLine(tally, money)}
          </Text>
          <Button
            title="Save final chips"
            onPress={() => void save()}
            busy={busy}
            disabled={tally.invalid.length > 0 || Object.keys(tally.counted).length === 0}
          />
          <Button title="Cancel" variant="secondary" onPress={onClose} />
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.md, gap: space.md, paddingBottom: space.xl },
  title: { color: colors.text, fontSize: 22, fontWeight: '700', marginTop: space.sm },
  message: { color: colors.muted, fontSize: 15, lineHeight: 21 },
  card: {
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm + 2 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  flex: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 16, fontWeight: '700' },
  detail: { color: colors.muted, fontSize: 13.5 },
  debt: { color: colors.accent, fontSize: 13.5, fontWeight: '600' },
  choices: { flexDirection: 'row', gap: 6, marginTop: 4 },
  choice: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border },
  choiceOn: { borderColor: colors.accent },
  choiceText: { color: colors.muted, fontSize: 12.5, fontWeight: '700' },
  choiceTextOn: { color: colors.accent },
  input: {
    minWidth: 104,
    textAlign: 'right',
    color: colors.text,
    fontSize: 17,
    fontVariant: ['tabular-nums'],
    padding: space.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  inputBad: { borderColor: colors.danger },
  locked: { opacity: 0.5 },
  tally: { color: colors.muted, fontSize: 17, fontWeight: '700', textAlign: 'center', fontVariant: ['tabular-nums'] },
  good: { color: colors.win },
  bad: { color: colors.loss },
});
