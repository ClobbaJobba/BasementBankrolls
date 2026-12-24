import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import type { FlipLogRow } from '../../api/types';
import { formatMoney, moneyTone } from '../../lib/money';
import { Button } from '../../ui/Button';
import { Card, Row, SectionTitle } from '../../ui/Card';
import { colors, space } from '../../ui/theme';
import type { SessionView } from '../types';
import { flipPot, flipResult } from './results';

/** A logged flip on its session page: the price, the pot, who won, and everyone's result. */
export function FlipPanel({ session, players, gameData, currency, me, myUserId, groupRole, numbers = 'full', places = {}, myResultCents }: SessionView) {
  const log = gameData.flips as FlipLogRow | null | undefined;
  // A discreet group can keep the others' numbers from you, and the price gives them all away.
  if (numbers !== 'full') {
    return (
      <View style={styles.wrap}>
        <SectionTitle>Players</SectionTitle>
        <Card>
          {[...players]
            .sort((a, b) => (places[a.id] ?? 0) - (places[b.id] ?? 0))
            .map((p) => {
              const mine = p.id === me?.id && myResultCents !== null && myResultCents !== undefined;
              return (
                <Row
                  key={p.id}
                  left={`${p.display_name}${p.id === me?.id ? ' (you)' : ''}`}
                  leftUserId={p.id === me?.id ? null : p.user_id}
                  sub={places[p.id] === 1 ? 'Winner' : undefined}
                  right={mine ? formatMoney(myResultCents, currency, { sign: true }) : ''}
                  rightTone={mine ? moneyTone(myResultCents) : undefined}
                />
              );
            })}
        </Card>
        <Text style={styles.muted}>{"This group keeps everyone's numbers private, so you only see your own."}</Text>
      </View>
    );
  }
  if (!log) return <Text style={styles.muted}>This is an old flips session, from before flips were logged.</Text>;

  const flip = { priceCents: log.price_cents, winnerId: log.winner_id, playerIds: players.map((p) => p.id) };
  const winner = players.find((p) => p.id === log.winner_id);
  const canEdit =
    (!!myUserId && session.created_by === myUserId) || groupRole === 'owner' || groupRole === 'admin';
  // Winner first, then everyone else.
  const ordered = [...players].sort((a, b) => Number(b.id === log.winner_id) - Number(a.id === log.winner_id));

  return (
    <View style={styles.wrap}>
      <Text style={styles.summary}>
        {`${formatMoney(log.price_cents, currency)} each · ${players.length} players · pot ${formatMoney(flipPot(flip), currency)}`}
      </Text>
      {winner ? <Text style={styles.winner}>{`${winner.id === me?.id ? 'You' : winner.display_name} won the pot`}</Text> : null}
      <SectionTitle>Players</SectionTitle>
      <Card>
        {ordered.map((p) => {
          const result = flipResult(p.id, flip);
          return (
            <Row
              key={p.id}
              left={`${p.display_name}${p.id === me?.id ? ' (you)' : ''}`}
              leftUserId={p.id === me?.id ? null : p.user_id}
              sub={p.id === log.winner_id ? 'Winner' : undefined}
              right={formatMoney(result, currency, { sign: true })}
              rightTone={moneyTone(result)}
            />
          );
        })}
      </Card>
      {canEdit ? (
        <Button
          title="Edit flip"
          variant="secondary"
          onPress={() => router.push(`/group/${session.group_id}/log/flips?session=${session.id}`)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  muted: { color: colors.muted },
  summary: { color: colors.text, fontSize: 16, textAlign: 'center' },
  winner: { color: colors.win, fontSize: 18, fontWeight: '700', textAlign: 'center' },
});
