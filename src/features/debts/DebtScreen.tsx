import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActionSheetIOS, Alert, Pressable, Share, StyleSheet, Text, View } from 'react-native';

import { answerDebtPayment, listDebts, listMyCreditLimits, payDebt, remindDebt } from '../../api/debts';
import { toApiError } from '../../api/rpc';
import { useAuth } from '../../lib/auth';
import { formatMoney } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Card, SectionTitle } from '../../ui/Card';
import { FormGroup } from '../../ui/FormGroup';
import { Pill } from '../../ui/Pill';
import { promptMoney } from '../../ui/promptMoney';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { colors, space } from '../../ui/theme';
import { Body } from '../../ui/Title';
import { PaySheet } from '../pay/PaySheet';
import { askCreditLimit } from './DebtsScreen';
import { debtErrorText, groupTabs, methodLabel, shortDate, tabPayments, type TabPayment } from './tabs';

/**
 * One tab (route /group/<id>/debt?debtor=…&creditor=…): what's left, the nights it came from
 * and every payment. Whoever owes pays from here or marks it paid; whoever is owed (or
 * hosted) confirms, or
 * records it, reminds them or forgives it.
 */
export function DebtScreen() {
  const { id, debtor, creditor } = useLocalSearchParams<{ id: string; debtor: string; creditor: string }>();
  const { profile } = useAuth();
  const myId = profile?.id;
  const [busy, setBusy] = useState(false);
  const [paying, setPaying] = useState(false);
  const state = useAsync(async () => {
    const [debts, limits] = await Promise.all([listDebts(id), myId ? listMyCreditLimits(id, myId) : {}]);
    return {
      tab: groupTabs(debts).find((t) => t.debtorKey === debtor && t.creditorKey === creditor) ?? null,
      limits: limits as Record<string, number>,
    };
  }, [id, debtor, creditor, myId]);

  useFocusEffect(
    useCallback(() => {
      void state.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) return <ErrorView onRetry={state.reload} />;
  const { tab, limits } = state.data;
  if (!tab) {
    return (
      <Screen>
        <Body muted>There’s nothing owed here any more.</Body>
      </Screen>
    );
  }
  const money = (c: number) => formatMoney(c, tab.currency);
  const payments = tabPayments(tab);
  const waiting = payments.filter((p) => !p.confirmed);
  const done = payments.filter((p) => p.confirmed);
  const toMe = tab.creditorUser === myId;
  // What there still is to mark: a payment that's waiting already covers its part.
  const open = tab.mine ? Math.max(tab.leftCents - tab.pendingCents, 0) : tab.leftCents;
  const limit = (tab.debtorId && limits[tab.debtorId]) || 0;

  async function act(action: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    try {
      await action();
      return true;
    } catch (e) {
      Alert.alert("Couldn't save that", debtErrorText(toApiError(e).code));
      return false;
    } finally {
      await state.reload();
      setBusy(false);
    }
  }

  const { debtId } = tab;
  const pay = () =>
    ActionSheetIOS.showActionSheetWithOptions(
      { title: tab.mine ? 'How did you pay?' : `How did ${tab.debtorName} pay?`, options: ['Cash', 'Payment app', 'Cancel'], cancelButtonIndex: 2 },
      (i) => {
        if (i > 1) return;
        void (async () => {
          const cents = await promptMoney('How much?', `${money(open)} left to pay. Part of it is fine.`, open);
          if (cents) await act(() => payDebt(debtId, cents, i === 0 ? 'cash' : 'app'));
        })();
      },
    );

  const remind = async () => {
    if (tab.debtorHasAccount && !(await act(() => remindDebt(debtId)))) return;
    try {
      // Also as a message, so it reaches them without opening the app.
      await Share.share({ message: `Hi ${tab.debtorName}, you still owe ${tab.creditorName} ${money(tab.leftCents)} from ${tab.groupName}.` });
    } catch {
      // Closing the share sheet is fine: the reminder is in the app either way.
    }
  };

  const forgive = async () => {
    const cents = await promptMoney('Forgive how much?', `${tab.debtorName} won't have to pay it. Nobody's results change.`, tab.leftCents);
    if (cents) await act(() => payDebt(debtId, cents, 'forgiven'));
  };

  const remove = (p: TabPayment) =>
    Alert.alert('Remove this payment?', `${money(p.cents)} goes back on the tab.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => void act(() => answerDebtPayment(p.batch, false)) },
    ]);

  const changeLimit = async () => {
    if (!tab.debtorId) return;
    const person = tab.debtorHasAccount ? { userId: tab.debtorId } : { guestId: tab.debtorId };
    if (await askCreditLimit(id, person, tab.debtorName, limit)) await state.reload();
  };

  return (
    <Screen scroll>
      <Stack.Screen options={{ title: tab.mine ? tab.creditorName : tab.debtorName }} />
      <Card>
        <Text style={styles.label}>{tab.mine ? `You owe ${tab.creditorName}` : `${tab.debtorName} owes ${toMe ? 'you' : tab.creditorName}`}</Text>
        <Text style={styles.big}>{money(tab.leftCents)}</Text>
        <Text style={styles.detail}>{[tab.groupName, tab.since ? `since ${shortDate(tab.since)}` : 'all paid'].join(' · ')}</Text>
        {tab.remindedAt && tab.leftCents > 0 ? <Text style={styles.detail}>{`Last reminder ${shortDate(tab.remindedAt)}`}</Text> : null}
      </Card>

      {waiting.length > 0 ? (
        <>
          <SectionTitle>Waiting for a yes</SectionTitle>
          <FormGroup>
            {waiting.map((p) => (
              <View key={p.batch} style={styles.row}>
                <View style={styles.flex}>
                  <Text style={styles.title}>{money(p.cents)}</Text>
                  <Text style={styles.detail}>{`${methodLabel(p.method)} · ${shortDate(p.at)}`}</Text>
                </View>
                {tab.canClose ? (
                  <>
                    <Pill title="Not paid" onPress={() => void act(() => answerDebtPayment(p.batch, false))} label={`${money(p.cents)} wasn't paid`} />
                    <Pill title="Confirm" primary busy={busy} onPress={() => void act(() => answerDebtPayment(p.batch, true))} label={`Confirm ${money(p.cents)}`} />
                  </>
                ) : tab.mine ? (
                  <Pill title="Take back" onPress={() => void act(() => answerDebtPayment(p.batch, false))} label={`Take back ${money(p.cents)}`} />
                ) : null}
              </View>
            ))}
          </FormGroup>
        </>
      ) : null}

      {open > 0 && tab.mine ? (
        <>
          <Button title={`Pay ${tab.creditorName}`} onPress={() => setPaying(true)} />
          <Button title="I paid" variant="secondary" onPress={pay} busy={busy} />
        </>
      ) : null}
      {paying ? (
        <PaySheet
          payeeId={tab.creditorUser}
          payeeName={tab.creditorName}
          cents={open}
          currency={tab.currency}
          detail={`What you owe in ${tab.groupName}`}
          onPaid={async (method) => {
            try {
              await payDebt(debtId, open, method);
            } catch (e) {
              return debtErrorText(toApiError(e).code);
            }
            void state.reload();
            return null;
          }}
          onClose={() => setPaying(false)}
        />
      ) : null}
      {open > 0 && tab.canClose ? (
        <>
          <Button title="Record a payment" onPress={pay} busy={busy} />
          <View style={styles.actions}>
            <View style={styles.flex}>
              <Button title="Remind" variant="secondary" onPress={() => void remind()} />
            </View>
            <View style={styles.flex}>
              <Button title="Forgive" variant="secondary" onPress={() => void forgive()} />
            </View>
          </View>
        </>
      ) : null}

      {toMe && tab.debtorId ? (
        <FormGroup>
          <Pressable accessibilityRole="button" accessibilityLabel={`Credit limit, ${money(limit)}`} onPress={() => void changeLimit()} style={styles.row}>
            <Text style={[styles.title, styles.flex]}>Credit limit</Text>
            <Text style={styles.link}>{limit > 0 ? money(limit) : 'No credit'}</Text>
          </Pressable>
        </FormGroup>
      ) : null}

      <SectionTitle>Where it came from</SectionTitle>
      <FormGroup>
        {[...tab.nights].reverse().map((d) => (
          <Pressable
            key={d.id}
            accessibilityRole="button"
            accessibilityLabel={`Open ${d.sessionTitle}`}
            onPress={() => router.push(`/session/${d.sessionId}`)}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <View style={styles.flex}>
              <Text style={styles.title}>{d.sessionTitle}</Text>
              <Text style={styles.detail}>
                {`${shortDate(d.endedAt)} · ${d.leftCents === 0 ? 'paid' : d.leftCents < d.amountCents ? `${money(d.leftCents)} left` : 'not paid'}`}
              </Text>
            </View>
            <Text style={styles.amount}>{money(d.amountCents)}</Text>
            <Text style={styles.chevron}>›</Text>
          </Pressable>
        ))}
      </FormGroup>

      {done.length > 0 ? (
        <>
          <SectionTitle>Payments</SectionTitle>
          <FormGroup>
            {done.map((p) => (
              <View key={p.batch} style={styles.row}>
                <View style={styles.flex}>
                  <Text style={styles.title}>{money(p.cents)}</Text>
                  <Text style={styles.detail}>{`${methodLabel(p.method)} · ${shortDate(p.at)}`}</Text>
                </View>
                {/* One off a payout is changed from that night's cash-out. */}
                {tab.canClose && p.method !== 'payout' ? <Pill title="Remove" onPress={() => remove(p)} label={`Remove ${money(p.cents)}`} /> : null}
              </View>
            ))}
          </FormGroup>
        </>
      ) : null}
      <Body muted>Only the two of you and the host of each night can see this, plus co-hosts on nights they helped run.</Body>
    </Screen>
  );
}

const styles = StyleSheet.create({
  label: { color: colors.muted, fontSize: 14 },
  big: { color: colors.accent, fontSize: 32, fontWeight: '800', fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm + 2 },
  actions: { flexDirection: 'row', gap: space.sm },
  pressed: { opacity: 0.6 },
  flex: { flex: 1, gap: 2 },
  title: { color: colors.text, fontSize: 16, fontWeight: '600' },
  detail: { color: colors.muted, fontSize: 13.5 },
  amount: { color: colors.text, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  link: { color: colors.accent, fontSize: 15, fontWeight: '700' },
  chevron: { color: colors.muted, fontSize: 22 },
});
