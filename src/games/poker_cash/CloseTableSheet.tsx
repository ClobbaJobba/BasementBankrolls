import { useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { formatMoney } from '../../lib/money';
import { Button } from '../../ui/Button';
import { SectionTitle } from '../../ui/Card';
import { Pill } from '../../ui/Pill';
import { colors, radius, space } from '../../ui/theme';
import { cashOutWithDebt, owedOn, paidByLabel, type PaidBy } from './bank';
import { closePayouts, closeTally, isSettled, tallyLine } from './closeTable';
import type { PokerPlayerLine } from './summary';

/**
 * Final chips: what everyone is leaving with, and how far off the buy-ins it is, updating as
 * you type. Approved cash-outs are already counted and only listed; the boxes are for anyone
 * who hasn't cashed out, or whose cash-out is waiting for approval (filled in; saving
 * approves it). An empty box is skipped, so that player stays in. For the host it's the first
 * step of ending the session. Mount it only while it's open.
 */
export function CloseTableSheet({
  lines,
  currency,
  lockedId,
  past = {},
  payouts,
  onSave,
  onApproveBuyIns,
  onContinue,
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
  /** Approves a player's waiting buy-ins, which would stop the session ending. */
  onApproveBuyIns(playerId: string): Promise<unknown>;
  /** The host is ending the session: goes on once everything is saved. Left out for a co-host, who only counts. */
  onContinue?: () => void;
  onClose(): void;
}) {
  // Only what's typed here: anything else shows the cash-out as it stands, even one that comes in meanwhile.
  const [edits, setEdits] = useState<Record<string, string>>({});
  const typed = Object.fromEntries(lines.map((l) => [l.player.id, edits[l.player.id] ?? (l.cashOut === null ? '' : (l.cashOut / 100).toFixed(2))]));
  // Approved cash-outs the host is correcting.
  const [changing, setChanging] = useState<string[]>([]);
  const settled = lines.filter((l) => isSettled(l) && !changing.includes(l.player.id));
  const open = lines.filter((l) => !settled.includes(l));
  const waiting = onContinue ? lines.filter((l) => l.buyIns.some((b) => !b.approved)) : [];
  const [approving, setApproving] = useState<string | null>(null);
  // Closed, and waiting for it to slide away before the next screen opens over it.
  const [leaving, setLeaving] = useState(false);
  // How each payout is going, where you've picked.
  const [how, setHow] = useState<Record<string, PaidBy>>({});
  const [busy, setBusy] = useState<'save' | 'continue' | null>(null);
  const money = (cents: number) => formatMoney(cents, currency);
  const tally = closeTally(lines, typed);
  const done = tally.missing === 0 && tally.invalid.length === 0;

  async function save(then: 'save' | 'continue') {
    setBusy(then);
    const ok = await onSave(tally.counted, payouts ? closePayouts(open, tally.counted, how, payouts) : {});
    setBusy(null);
    if (!ok) return;
    if (then === 'save') onClose();
    else if (Platform.OS === 'ios') setLeaving(true);
    else onContinue?.();
  }

  async function approve(playerId: string) {
    setApproving(playerId);
    await onApproveBuyIns(playerId);
    setApproving(null);
  }

  return (
    <Modal
      visible={!leaving}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
      onDismiss={() => {
        if (leaving) onContinue?.();
      }}
    >
      <View style={styles.sheet}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag">
          <Text style={styles.title} accessibilityRole="header">
            Final chips
          </Text>
          <Text style={styles.message}>
            {open.length > 0
              ? 'Enter what their chips are worth, 0 if they busted. Leave a box empty for anyone still playing.'
              : 'Everyone has cashed out.'}
          </Text>
          {waiting.length > 0 ? (
            <>
              <SectionTitle>Buy-ins to approve first</SectionTitle>
              <View style={styles.card}>
                {waiting.map((l, i) => {
                  const cents = l.buyIns.reduce((sum, b) => sum + (b.approved ? 0 : b.amount_cents), 0);
                  return (
                    <View key={l.player.id} style={[styles.row, i > 0 && styles.divider]}>
                      <View style={styles.flex}>
                        <Text style={styles.name}>{l.player.display_name}</Text>
                        <Text style={styles.detail}>{`${money(cents)} buy-in`}</Text>
                      </View>
                      <Pill
                        title="Approve"
                        primary
                        busy={approving === l.player.id}
                        onPress={() => void approve(l.player.id)}
                        label={`Approve ${l.player.display_name}'s buy-in`}
                      />
                    </View>
                  );
                })}
              </View>
            </>
          ) : null}
          {open.length > 0 ? <SectionTitle>To count</SectionTitle> : null}
          {open.length > 0 ? (
            <View style={styles.card}>
              {open.map((l, i) => {
                const { player } = l;
                const owed = owedOn(l.buyIns);
                const cents = tally.counted[player.id];
                const debt = owed > 0 && cents !== undefined ? cashOutWithDebt(cents, owed) : null;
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
                        {l.cashOut !== null && !l.approved ? ' · cash-out waiting for approval' : ''}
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
                      onChangeText={(t) => setEdits((v) => ({ ...v, [player.id]: t }))}
                      keyboardType="decimal-pad"
                      selectTextOnFocus
                      placeholder="0.00"
                      placeholderTextColor={colors.muted}
                      accessibilityLabel={`${player.display_name}'s final chips`}
                      style={[styles.input, tally.invalid.includes(player.id) && styles.inputBad]}
                    />
                  </View>
                );
              })}
            </View>
          ) : null}
          {settled.length > 0 ? (
            <>
              <SectionTitle>Already cashed out</SectionTitle>
              <View style={styles.card}>
                {settled.map((l, i) => (
                  <View key={l.player.id} style={[styles.row, i > 0 && styles.divider]}>
                    <View style={styles.flex}>
                      <Text style={styles.name}>{l.player.display_name}</Text>
                      <Text style={styles.detail}>{`In for ${money(l.buyInTotal)}`}</Text>
                    </View>
                    <Text style={styles.amount}>{money(l.cashOut ?? 0)}</Text>
                    {l.player.id === lockedId ? null : (
                      <Pill
                        title="Change"
                        onPress={() => setChanging((v) => [...v, l.player.id])}
                        label={`Change ${l.player.display_name}'s final chips`}
                      />
                    )}
                  </View>
                ))}
              </View>
            </>
          ) : null}
          <Text accessibilityLiveRegion="polite" style={[styles.tally, done && (tally.difference === 0 ? styles.good : styles.bad)]}>
            {tallyLine(tally, money)}
          </Text>
          {onContinue ? (
            <Button
              title={done && tally.difference !== 0 ? 'Continue anyway' : 'Continue'}
              onPress={() => void save('continue')}
              busy={busy === 'continue'}
              disabled={!done || waiting.length > 0 || busy !== null}
            />
          ) : null}
          {open.length > 0 || !onContinue ? (
            <Button
              title={onContinue ? 'Save and keep playing' : 'Save final chips'}
              variant={onContinue ? 'secondary' : 'primary'}
              onPress={() => void save('save')}
              busy={busy === 'save'}
              disabled={tally.invalid.length > 0 || Object.keys(tally.counted).length === 0 || busy !== null}
            />
          ) : null}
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
    width: 112,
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
  amount: { color: colors.text, fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  inputBad: { borderColor: colors.danger },
  tally: { color: colors.muted, fontSize: 17, fontWeight: '700', textAlign: 'center', fontVariant: ['tabular-nums'] },
  good: { color: colors.win },
  bad: { color: colors.loss },
});
