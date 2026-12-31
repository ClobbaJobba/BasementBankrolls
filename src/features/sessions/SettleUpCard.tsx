import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Share, StyleSheet, Text, View } from 'react-native';

import { listDebts, payDebt, type Debt } from '../../api/debts';
import { toApiError } from '../../api/rpc';
import type { SessionPlayer, SessionResult } from '../../api/types';
import { formatMoney } from '../../lib/money';
import { netsFromResults, settleUp, type Payment } from '../../lib/settleUp';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Card, SectionTitle } from '../../ui/Card';
import { Pill } from '../../ui/Pill';
import { colors, space } from '../../ui/theme';
import { tabHref } from '../debts/DebtsScreen';
import { debtErrorText, debtStatus, groupTabs } from '../debts/tabs';
import { PaySheet, paidWays } from '../pay/PaySheet';

/** What the payments can't cover when the session ended with a difference, or null when it adds up. */
export function settleGap(results: readonly SessionResult[], currency: string): string | null {
  const diff = results.reduce((sum, r) => sum + r.result_cents, 0);
  if (diff === 0) return null;
  const off = formatMoney(Math.abs(diff), currency);
  return diff > 0
    ? `The session ended with the numbers ${off} off, so ${off} of the winnings has nobody to pay it.`
    : `The session ended with the numbers ${off} off, so ${off} of the losses has nobody to go to.`;
}

/** The text that goes to the group chat: one payment per line. */
export function settleUpText(title: string, payments: readonly Payment[], currency: string, gap: string | null = null): string {
  if (payments.length === 0 && !gap) return `${title}: everyone broke even, so nobody pays anyone.`;
  return [`${title}: who pays who`, ...payments.map((p) => `${p.fromName} pays ${p.toName} ${formatMoney(p.cents, currency)}`), ...(gap ? [gap] : [])].join(
    '\n',
  );
}

/** The debt one payment on the card became, if you're allowed to see it. Debts know people, not seats. */
export function debtFor(payment: Payment, sessionId: string, players: readonly SessionPlayer[], debts: readonly Debt[]): Debt | null {
  const key = (playerId: string) => {
    const p = players.find((x) => x.id === playerId);
    return p?.user_id ?? (p?.guest_id ? `guest:${p.guest_id}` : `seat:${playerId}`);
  };
  const from = key(payment.from);
  const to = key(payment.to);
  return debts.find((d) => d.sessionId === sessionId && d.kind === 'settle' && d.debtorKey === from && d.creditorKey === to) ?? null;
}

/**
 * On an ended "Settle up after" session (no bank): the fewest payments that square
 * everyone up, worked out from the saved results, with a Share button for the group chat.
 * Your own lines have I paid, and every line you can see the debt of says where it stands.
 */
export function SettleUpCard({
  title,
  sessionId,
  groupId,
  myUserId,
  players,
  results,
  currency,
  onOpenDebts,
}: {
  title: string;
  sessionId: string;
  groupId: string;
  myUserId: string | null;
  players: readonly SessionPlayer[];
  results: readonly SessionResult[];
  currency: string;
  /** Opens the group's debts, where these are kept until they're paid. Left out for nights from before that. */
  onOpenDebts?(): void;
}) {
  const payments = settleUp(netsFromResults(results, players));
  const gap = settleGap(results, currency);
  const tracked = !!onOpenDebts;
  // Without these the card still says who pays who, just without the buttons.
  const debts = useAsync(async () => (tracked ? await listDebts(groupId) : []), [tracked, groupId, sessionId]);
  // Coming back from a tab's page, where a payment may just have been confirmed.
  useFocusEffect(
    useCallback(() => {
      if (tracked) void debts.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tracked]),
  );
  const [paying, setPaying] = useState<string | null>(null);
  const tabs = groupTabs(debts.data ?? []);
  const tabOf = (debtId: string) => tabs.find((t) => t.nights.some((d) => d.id === debtId)) ?? null;
  const isMe = (playerId: string) => !!myUserId && players.find((p) => p.id === playerId)?.user_id === myUserId;

  async function share() {
    try {
      await Share.share({ message: settleUpText(title, payments, currency, gap) });
    } catch {
      Alert.alert("Couldn't share", 'Try again.');
    }
  }

  function side(p: Payment) {
    const debt = debtFor(p, sessionId, players, debts.data ?? []);
    const tab = debt ? tabOf(debt.id) : null;
    if (!debt || !tab) return null;
    const status = debtStatus(debt);
    if (status === 'paid') return <Text style={styles.paid}>Paid</Text>;
    if (status === 'waiting') {
      // Your own payments never count until the other person says yes.
      return debt.canClose ? (
        <Pill title="Confirm" primary label={`Confirm ${p.fromName} paid ${p.toName}`} onPress={() => router.push(tabHref(tab))} />
      ) : (
        <Text style={styles.waiting}>Waiting for a yes</Text>
      );
    }
    return debt.mine ? <Pill title="I paid" primary label={`I paid ${p.toName}`} onPress={() => setPaying(debt.id)} /> : null;
  }

  const paid = paying ? tabOf(paying) : null;
  // The oldest night is paid off first, so paying covers everything between the two of you.
  const toPay = paid ? paid.leftCents - paid.pendingCents : 0;
  const thisNight = paid?.nights.find((d) => d.id === paying);
  const waitingHere = thisNight ? thisNight.payments.reduce((n, x) => n + (x.confirmed ? 0 : x.cents), 0) : 0;
  const elsewhere = thisNight ? toPay - (thisNight.leftCents - waitingHere) : 0;

  return (
    <>
      <SectionTitle>Who pays who</SectionTitle>
      <Card>
        {payments.length === 0 && !gap ? (
          <Text style={styles.muted}>Everyone broke even, so nobody pays anyone.</Text>
        ) : (
          payments.map((p) => (
            <View key={`${p.from}:${p.to}`} style={styles.row}>
              <View style={styles.flex}>
                <Text style={styles.who}>{isMe(p.from) ? `You pay ${p.toName}` : `${p.fromName} pays ${isMe(p.to) ? 'you' : p.toName}`}</Text>
                <Text style={styles.cents}>{formatMoney(p.cents, currency)}</Text>
              </View>
              {side(p)}
            </View>
          ))
        )}
        {gap ? <Text style={styles.muted}>{gap}</Text> : null}
      </Card>
      {paid && paying && toPay > 0 ? (
        <PaySheet
          title={`How did you pay ${paid.creditorName}?`}
          cents={toPay}
          currency={paid.currency}
          detail={elsewhere > 0 ? `Includes ${formatMoney(elsewhere, paid.currency)} you owe from other games` : `For ${title}`}
          after={`${paid.creditorName} confirms it once they have the money.`}
          ways={paidWays(toPay, paid.currency, async (method) => {
            try {
              await payDebt(paying, toPay, method);
            } catch (e) {
              return debtErrorText(toApiError(e).code);
            }
            void debts.reload();
            return null;
          })}
          onClose={() => setPaying(null)}
        />
      ) : null}
      <Button title="Share who pays who" variant="secondary" onPress={() => void share()} />
      {onOpenDebts && payments.length > 0 ? <Button title="See what's been paid" variant="secondary" onPress={onOpenDebts} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  muted: { color: colors.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1, gap: 2 },
  who: { color: colors.text, fontSize: 17, fontWeight: '600' },
  cents: { color: colors.muted, fontSize: 15, fontVariant: ['tabular-nums'] },
  paid: { color: colors.win, fontSize: 14, fontWeight: '700' },
  waiting: { color: colors.accent, fontSize: 14, fontWeight: '600' },
});
