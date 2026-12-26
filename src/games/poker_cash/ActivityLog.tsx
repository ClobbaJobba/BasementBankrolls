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
 * The lines under an activity: who approved it (left out when it's their own number) and who
 * undid it, or who made the correction. Everyone at the table sees these, so a changed number is
 * never a surprise.
 */
export function activityNotes(e: PokerActivity, money: (cents: number) => string): string[] {
  switch (e.kind) {
    case 'buy_in_removed':
      return [`Removed by ${e.by}`];
    case 'cash_out_changed':
      return [`Changed by ${e.by}`];
    case 'ended_with_difference':
      return [`Cash-outs were ${money(Math.abs(e.amountCents))} ${e.amountCents > 0 ? 'more' : 'less'} than the buy-ins. No results were changed.`];
    case 'bank_changed':
    case 'host_changed':
      return e.handover?.from ? [`Took over from ${e.handover.from}`] : [];
    default:
      return [
        ...(e.by && !e.pending && e.by !== e.player?.display_name ? [`Approved by ${e.by}`] : []),
        ...(e.undone ? [`${e.undone.declined ? 'Declined' : 'Undone'} by ${e.undone.by}`] : []),
      ];
  }
}

/**
 * The session's buy-ins, rebuys, cash-outs, corrections and changes of bank or host, newest first, each with its time. `full`
 * is the session's Activity tab: every line, no title, and a line when there's nothing yet. Tapping
 * a line `undoOf` gives an action for runs it, and this is the only place to undo anything.
 */
export function ActivityLog({
  players,
  buyIns,
  edits,
  currency,
  startedAt,
  myPlayerId,
  full = false,
  undoOf,
}: {
  players: SessionPlayer[];
  buyIns: BuyIn[];
  edits?: PokerEdit[];
  currency: string;
  startedAt: string;
  myPlayerId?: string | null;
  full?: boolean;
  /** What tapping a line does, or null when it isn't yours to undo. */
  undoOf?(entry: PokerActivity): (() => void) | null;
}) {
  const [showAll, setShowAll] = useState(false);
  const myUserId = players.find((p) => p.id === myPlayerId)?.user_id;
  const events = pokerActivity(players, buyIns, edits);
  const money = (cents: number) => formatMoney(cents, currency);
  if (events.length === 0) {
    return full ? (
      <Card>
        <Text style={styles.empty}>No buy-ins yet.</Text>
      </Card>
    ) : null;
  }
  const undoes = new Map(events.map((e) => [e.key, (!e.undone && undoOf?.(e)) || null]));
  const canUndo = [...undoes.values()].some((u) => u !== null);
  const shown = showAll || full ? events : events.slice(0, ACTIVITY_PREVIEW);

  return (
    <View style={styles.wrap}>
      {full ? null : <SectionTitle>Activity</SectionTitle>}
      <Card>
        {canUndo ? <Text style={styles.note}>Tap a buy-in or cash-out to undo it.</Text> : null}
        {shown.map((e) => {
          const name = e.handover ? (myUserId && e.handover.userId === myUserId ? 'You' : e.handover.to) : !e.player ? (e.by ?? 'The host') : e.player.id === myPlayerId ? 'You' : e.player.display_name;
          const notes = activityNotes(e, money);
          const undo = undoes.get(e.key);
          const amount = e.handover ? '' : e.kind === 'ended_with_difference' ? formatMoney(e.amountCents, currency, { sign: true }) : money(e.amountCents);
          return (
            <Pressable
              key={e.key}
              disabled={!undo}
              onPress={undo ?? undefined}
              accessibilityRole={undo ? 'button' : undefined}
              accessibilityHint={undo ? 'Undoes it' : undefined}
              style={({ pressed }) => [styles.line, pressed && styles.pressed]}
              accessibilityLabel={`${name} ${activityVerb(e.kind)}${amount ? ' ' : ''}${e.oldCents !== undefined ? `from ${money(e.oldCents)} to ` : ''}${amount}${notes.map((n) => `. ${n}`).join('')}`}
            >
              <Text style={styles.time}>{e.at ? activityTime(e.at, startedAt) : '–'}</Text>
              <View style={styles.body}>
                <Text style={styles.text}>
                  <Text style={styles.name}>{name}</Text>
                  {` ${activityVerb(e.kind)}`}
                </Text>
                {notes.map((n) => (
                  <Text key={n} style={styles.note}>
                    {n}
                  </Text>
                ))}
                {e.pending ? <Text style={styles.pending}>{e.unconfirmed ? 'Unconfirmed' : 'Waiting for approval'}</Text> : null}
              </View>
              <Text style={[styles.amount, e.kind === 'cash_out' && styles.out, (e.undone || e.kind === 'buy_in_removed') && styles.crossed]}>
                {e.oldCents !== undefined ? (
                  <>
                    <Text style={styles.crossed}>{money(e.oldCents)}</Text>{' '}
                  </>
                ) : null}
                {amount}
              </Text>
            </Pressable>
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
  pressed: { opacity: 0.6 },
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
