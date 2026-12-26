import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { BuyIn, PokerEdit, SessionPlayer } from '../../api/types';
import { formatMoney } from '../../lib/money';
import { Card, SectionTitle } from '../../ui/Card';
import { colors, space } from '../../ui/theme';
import { activityTime, activityVerb, pokerActivity, type PokerActivity } from './activity';

/** How many lines show before "Show all". */
export const ACTIVITY_PREVIEW = 5;

/**
 * The line under an activity: who approved it (left out when it's their own number), or who
 * made the correction. Everyone at the table sees these, so a changed number is never a surprise.
 */
export function activityNote(e: PokerActivity, money: (cents: number) => string): string | null {
  switch (e.kind) {
    case 'buy_in_removed':
      return `Removed by ${e.by}`;
    case 'cash_out_changed':
      return `Changed by ${e.by}`;
    case 'ended_with_difference':
      return `Cash-outs were ${money(Math.abs(e.amountCents))} ${e.amountCents > 0 ? 'more' : 'less'} than the buy-ins. No results were changed.`;
    default:
      return e.by && e.by !== e.player?.display_name ? `Approved by ${e.by}` : null;
  }
}

/**
 * The session's buy-ins, rebuys, cash-outs and corrections, newest first, each with its time. `full`
 * is the session's Activity tab: every line, no title, and a line when there's nothing yet.
 */
export function ActivityLog({
  players,
  buyIns,
  edits,
  currency,
  startedAt,
  myPlayerId,
  full = false,
}: {
  players: SessionPlayer[];
  buyIns: BuyIn[];
  edits?: PokerEdit[];
  currency: string;
  startedAt: string;
  myPlayerId?: string | null;
  full?: boolean;
}) {
  const [showAll, setShowAll] = useState(false);
  const events = pokerActivity(players, buyIns, edits);
  const money = (cents: number) => formatMoney(cents, currency);
  if (events.length === 0) {
    return full ? (
      <Card>
        <Text style={styles.empty}>No buy-ins yet.</Text>
      </Card>
    ) : null;
  }
  const shown = showAll || full ? events : events.slice(0, ACTIVITY_PREVIEW);

  return (
    <View style={styles.wrap}>
      {full ? null : <SectionTitle>Activity</SectionTitle>}
      <Card>
        {shown.map((e) => {
          const name = !e.player ? (e.by ?? 'The host') : e.player.id === myPlayerId ? 'You' : e.player.display_name;
          const note = activityNote(e, money);
          const amount = e.kind === 'ended_with_difference' ? formatMoney(e.amountCents, currency, { sign: true }) : money(e.amountCents);
          return (
            <View key={e.key} style={styles.line} accessibilityLabel={`${name} ${activityVerb(e.kind)} ${e.oldCents !== undefined ? `from ${money(e.oldCents)} to ` : ''}${amount}${note ? `. ${note}` : ''}`}>
              <Text style={styles.time}>{e.at ? activityTime(e.at, startedAt) : '–'}</Text>
              <View style={styles.body}>
                <Text style={styles.text}>
                  <Text style={styles.name}>{name}</Text>
                  {` ${activityVerb(e.kind)}`}
                </Text>
                {note && !e.pending ? <Text style={styles.note}>{note}</Text> : null}
                {e.pending ? <Text style={styles.pending}>{e.unconfirmed ? 'Unconfirmed' : 'Waiting for approval'}</Text> : null}
              </View>
              <Text style={[styles.amount, e.kind === 'cash_out' && styles.out, e.kind === 'buy_in_removed' && styles.crossed]}>
                {e.oldCents !== undefined ? (
                  <>
                    <Text style={styles.crossed}>{money(e.oldCents)}</Text>{' '}
                  </>
                ) : null}
                {amount}
              </Text>
            </View>
          );
        })}
        {!full && events.length > ACTIVITY_PREVIEW ? (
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
  note: { color: colors.muted, fontSize: 13 },
  crossed: { color: colors.muted, textDecorationLine: 'line-through' },
  pending: { color: colors.accent, fontSize: 13 },
  amount: { color: colors.text, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  out: { color: colors.muted },
  more: { paddingTop: space.xs },
  empty: { color: colors.muted, fontSize: 15 },
  moreText: { color: colors.accent, fontSize: 15, fontWeight: '600' },
});
