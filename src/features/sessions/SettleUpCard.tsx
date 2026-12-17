import { Alert, Share, StyleSheet, Text } from 'react-native';

import type { SessionPlayer, SessionResult } from '../../api/types';
import { formatMoney } from '../../lib/money';
import { netsFromResults, settleUp, type Payment } from '../../lib/settleUp';
import { Button } from '../../ui/Button';
import { Card, Row, SectionTitle } from '../../ui/Card';
import { colors } from '../../ui/theme';

/** The text that goes to the group chat: one payment per line. */
export function settleUpText(title: string, payments: readonly Payment[], currency: string): string {
  if (payments.length === 0) return `${title}: everyone broke even, so nobody pays anyone.`;
  return [`${title}: who pays who`, ...payments.map((p) => `${p.fromName} pays ${p.toName} ${formatMoney(p.cents, currency)}`)].join(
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
}: {
  title: string;
  players: readonly SessionPlayer[];
  results: readonly SessionResult[];
  currency: string;
}) {
  const payments = settleUp(netsFromResults(results, players));

  async function share() {
    try {
      await Share.share({ message: settleUpText(title, payments, currency) });
    } catch {
      Alert.alert("Couldn't share", 'Try again.');
    }
  }

  return (
    <>
      <SectionTitle>Who pays who</SectionTitle>
      <Card>
        {payments.length === 0 ? (
          <Text style={styles.muted}>Everyone broke even, so nobody pays anyone.</Text>
        ) : (
          payments.map((p) => (
            <Row key={`${p.from}:${p.to}`} left={`${p.fromName} pays ${p.toName}`} right={formatMoney(p.cents, currency)} />
          ))
        )}
      </Card>
      <Button title="Share who pays who" variant="secondary" onPress={() => void share()} />
    </>
  );
}

const styles = StyleSheet.create({
  muted: { color: colors.muted },
});
