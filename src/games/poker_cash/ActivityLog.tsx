import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { BuyIn, SessionPlayer } from '../../api/types';
import { formatMoney } from '../../lib/money';
import { Card, SectionTitle } from '../../ui/Card';
import { colors, space } from '../../ui/theme';
import { activityTime, activityVerb, pokerActivity } from './activity';

/** How many lines show before "Show all". */
export const ACTIVITY_PREVIEW = 5;

/** The session's buy-ins, rebuys and cash-outs, newest first, each with its time. */
export function ActivityLog({
  players,
  buyIns,
  currency,
  startedAt,
  myPlayerId,
}: {
  players: SessionPlayer[];
  buyIns: BuyIn[];
  currency: string;
  startedAt: string;
  myPlayerId?: string | null;
}) {
  const [showAll, setShowAll] = useState(false);
  const events = pokerActivity(players, buyIns);
  if (events.length === 0) return null;
  const shown = showAll ? events : events.slice(0, ACTIVITY_PREVIEW);

  return (
    <View style={styles.wrap}>
      <SectionTitle>Activity</SectionTitle>
      <Card>
        {shown.map((e) => {
          const name = e.player.id === myPlayerId ? 'You' : e.player.display_name;
          return (
            <View key={e.key} style={styles.line} accessibilityLabel={`${name} ${activityVerb(e.kind)} ${formatMoney(e.amountCents, currency)}`}>
              <Text style={styles.time}>{e.at ? activityTime(e.at, startedAt) : '–'}</Text>
              <View style={styles.body}>
                <Text style={styles.text}>
                  <Text style={styles.name}>{name}</Text>
                  {` ${activityVerb(e.kind)}`}
                </Text>
                {e.pending ? <Text style={styles.pending}>Waiting for approval</Text> : null}
              </View>
              <Text style={[styles.amount, e.kind === 'cash_out' && styles.out]}>{formatMoney(e.amountCents, currency)}</Text>
            </View>
          );
        })}
        {events.length > ACTIVITY_PREVIEW ? (
          <Pressable accessibilityRole="button" onPress={() => setShowAll((s) => !s)} hitSlop={8} style={styles.more}>
            <Text style={styles.moreText}>{showAll ? 'Show less' : `Show all ${events.length}`}</Text>
          </Pressable>
        ) : null}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, paddingVertical: 2 },
  time: { color: colors.muted, fontSize: 14, minWidth: 64, fontVariant: ['tabular-nums'] },
  body: { flex: 1 },
  text: { color: colors.text, fontSize: 15 },
  name: { fontWeight: '700' },
  pending: { color: colors.accent, fontSize: 13 },
  amount: { color: colors.text, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  out: { color: colors.muted },
  more: { paddingTop: space.xs },
  moreText: { color: colors.accent, fontSize: 15, fontWeight: '600' },
});
