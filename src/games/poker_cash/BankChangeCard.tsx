import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { formatMoney } from '../../lib/money';
import { Button } from '../../ui/Button';
import { colors, radius, space } from '../../ui/theme';
import { sentText } from './bankChange';
import type { BankChange } from './data';

/**
 * The bank being handed over, at the top of the session for the two people in it and whoever
 * runs the table. The new bank answers; the old bank and the host can call it off.
 */
export function BankChangeCard({
  change,
  myId,
  nowCents,
  canCancel,
  currency,
  onAnswer,
  onCancel,
}: {
  change: BankChange;
  myId: string | null;
  /** What the bank holds now, or null when it isn't yours to see: more may have come in since. */
  nowCents: number | null;
  canCancel: boolean;
  currency: string;
  onAnswer(answer: 'done' | 'not_arrived' | 'declined'): Promise<unknown>;
  onCancel(): Promise<unknown>;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const money = (cents: number) => formatMoney(cents, currency);
  const mine = change.toUser === myId;
  const from = change.fromUser === myId ? 'You' : change.fromName;
  const amount = money(change.cents);
  const since = nowCents === null ? 0 : nowCents - change.cents;

  async function run(key: string, action: () => Promise<unknown>) {
    setBusy(key);
    await action();
    setBusy(null);
  }
  const callOff = () =>
    Alert.alert('Call off the change?', `${from === 'You' ? 'You stay' : `${from} stays`} the bank.${change.cents > 0 ? ` If the ${amount} was already sent, get it back from ${change.toName}.` : ''}`, [
      { text: 'Keep waiting', style: 'cancel' },
      { text: 'Call it off', style: 'destructive', onPress: () => void run('cancel', onCancel) },
    ]);

  if (change.status === 'declined') {
    // Only the side that asked has something to do about it.
    if (!canCancel) return null;
    return (
      <View style={styles.card}>
        <Text style={styles.title}>{`${change.toName} doesn’t want to be the bank`}</Text>
        <Text style={styles.text}>{`${from === 'You' ? 'You’re' : `${from} is`} still the bank.${change.cents > 0 ? ` If the ${amount} was already sent, get it back from ${change.toName}.` : ''}`}</Text>
        <Button title="OK" variant="secondary" busy={busy === 'cancel'} onPress={() => void run('cancel', onCancel)} />
      </View>
    );
  }

  const extra =
    since !== 0 ? (
      <Text style={styles.text}>
        {since > 0
          ? `${money(since)} more has come in since. ${mine ? `Get that from ${change.fromName} too.` : `Send ${change.toName} that too.`}`
          : `${money(-since)} has been paid out since. ${mine ? `Give that back to ${change.fromName}.` : `Get that back from ${change.toName}.`}`}
      </Text>
    ) : null;

  if (mine) {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>{`${change.fromName} wants you to be the bank`}</Text>
        {change.cents > 0 ? <Text style={styles.amount}>{amount}</Text> : null}
        <Text style={styles.text}>
          {change.cents > 0
            ? `Check that ${amount} arrived from ${change.fromName}${sentText(change.via)}. You’ll pay people out from it.`
            : 'There’s no money to pass on. Buy-ins come to you from now on, and you pay people out.'}
        </Text>
        {extra}
        <Button title={change.cents > 0 ? 'Received, I’m the bank' : 'I’ll be the bank'} busy={busy === 'done'} onPress={() => void run('done', () => onAnswer('done'))} />
        {change.cents > 0 && change.status !== 'not_arrived' ? (
          <Button title="It hasn’t arrived" variant="secondary" busy={busy === 'not_arrived'} onPress={() => void run('not_arrived', () => onAnswer('not_arrived'))} />
        ) : null}
        {change.status === 'not_arrived' ? <Text style={styles.text}>{`${change.fromName} knows it hasn’t arrived yet.`}</Text> : null}
        <Button title="I don’t want to be the bank" variant="secondary" busy={busy === 'declined'} onPress={() => void run('declined', () => onAnswer('declined'))} />
        {change.makeHost ? <Text style={styles.text}>You’ll also become the host.</Text> : null}
      </View>
    );
  }
  return (
    <View style={styles.card}>
      <Text style={styles.title}>{change.status === 'not_arrived' ? `${change.toName} says it hasn’t arrived` : `Waiting for ${change.toName}`}</Text>
      <Text style={styles.text}>
        {`${change.cents > 0 && change.via ? `${from} sent ${amount}${sentText(change.via)}. ` : change.cents > 0 ? `${from} ${from === 'You' ? 'send' : 'sends'} ${change.toName} ${amount}. ` : ''}${from === 'You' ? 'You’re' : `${from} is`} still the bank until ${change.toName} confirms${change.cents > 0 ? ' it arrived' : ''}.`}
      </Text>
      {extra}
      {canCancel ? <Button title="Call off the change" variant="secondary" busy={busy === 'cancel'} onPress={callOff} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.sm + 2, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.accent, backgroundColor: colors.surface },
  title: { color: colors.text, fontSize: 19, fontWeight: '700' },
  text: { color: colors.muted, fontSize: 14.5, lineHeight: 20 },
  amount: { color: colors.text, fontSize: 38, fontWeight: '800', textAlign: 'center', fontVariant: ['tabular-nums'] },
});
