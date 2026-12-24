import { Alert, Share, StyleSheet, Text } from 'react-native';

import type { SessionPlayer, SessionResult } from '../../api/types';
import { formatMoney } from '../../lib/money';
import { netsFromResults, settleUp, type Payment } from '../../lib/settleUp';
import { Button } from '../../ui/Button';
import { Card, Row, SectionTitle } from '../../ui/Card';
import { colors } from '../../ui/theme';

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

/**
 * On an ended "Settle up after" session (no bank): the fewest payments that square
 * everyone up, worked out from the saved results, with a Share button for the group chat.
 */
export function SettleUpCard({
  title,
  players,
  results,
  currency,
  onOpenDebts,
}: {
  title: string;
  players: readonly SessionPlayer[];
  results: readonly SessionResult[];
  currency: string;
  /** Opens the group's debts, where these are kept until they're paid. Left out for nights from before that. */
  onOpenDebts?(): void;
}) {
  const payments = settleUp(netsFromResults(results, players));
  const gap = settleGap(results, currency);

  async function share() {
    try {
      await Share.share({ message: settleUpText(title, payments, currency, gap) });
    } catch {
      Alert.alert("Couldn't share", 'Try again.');
    }
  }

  return (
    <>
      <SectionTitle>Who pays who</SectionTitle>
      <Card>
        {payments.length === 0 && !gap ? (
          <Text style={styles.muted}>Everyone broke even, so nobody pays anyone.</Text>
        ) : (
          payments.map((p) => (
            <Row key={`${p.from}:${p.to}`} left={`${p.fromName} pays ${p.toName}`} right={formatMoney(p.cents, currency)} />
          ))
        )}
        {gap ? <Text style={styles.muted}>{gap}</Text> : null}
      </Card>
      <Button title="Share who pays who" variant="secondary" onPress={() => void share()} />
      {onOpenDebts && payments.length > 0 ? <Button title="See what's been paid" variant="secondary" onPress={onOpenDebts} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  muted: { color: colors.muted },
});
