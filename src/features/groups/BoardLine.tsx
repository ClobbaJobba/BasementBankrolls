import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { BoardRow, GroupBoard } from '../../api/groupPage';
import { formatMoney, moneyTone } from '../../lib/money';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { openProfile } from '../../ui/ProfileLink';
import { colors, space } from '../../ui/theme';
import { nightsText } from './seasons';

/** One player on a leaderboard: place, picture, name with places moved, nights and result (what of it you can see). */
export function BoardLine({
  row,
  place = row.place,
  cents = row.cents,
  currency,
  isMe,
  showMove,
  tier,
  first,
}: {
  row: BoardRow;
  place?: number | null;
  cents?: number | null;
  currency: string;
  isMe?: boolean;
  showMove?: boolean;
  /** Their tier: its emoji sits beside the name, and its name is read out. */
  tier?: { badge: string; name: string } | null;
  first?: boolean;
}) {
  const tone = cents === null ? null : moneyTone(cents);
  const move = showMove && row.move ? row.move : 0;
  return (
    <Pressable
      accessibilityRole={row.userId ? 'button' : undefined}
      accessibilityLabel={[
        `${place === null ? '' : `${place}. `}${row.name}${isMe ? ', you' : ''}`,
        move ? `${move > 0 ? 'up' : 'down'} ${Math.abs(move)}` : null,
        cents === null ? null : formatMoney(cents, currency, { sign: true }),
        nightsText(row.nights),
        tier?.name,
      ]
        .filter(Boolean)
        .join(', ')}
      accessible
      disabled={!row.userId}
      onPress={() => row.userId && openProfile(row.userId)}
      style={({ pressed }) => [styles.row, !first && styles.divider, pressed && styles.pressed]}
    >
      {place === null ? null : <Text style={[styles.place, place === 1 && styles.gold]}>{place}</Text>}
      <Avatar name={row.name} path={row.avatar} size={36} />
      <View style={styles.who}>
        <View style={styles.line}>
          <Text style={styles.name} numberOfLines={1}>
            {row.name}
          </Text>
          {tier ? <Text style={styles.tier}>{tier.badge}</Text> : null}
          {isMe ? <Badge title="You" /> : null}
          {move ? <Text style={[styles.move, { color: move > 0 ? colors.win : colors.loss }]}>{`${move > 0 ? '▲' : '▼'}${Math.abs(move)}`}</Text> : null}
        </View>
        <Text style={styles.sub} numberOfLines={1}>
          {[row.username ? `@${row.username}` : null, nightsText(row.nights)].filter(Boolean).join(' · ')}
        </Text>
      </View>
      {cents === null ? null : <Text style={[styles.money, tone && { color: colors[tone] }]}>{formatMoney(cents, currency, { sign: true })}</Text>}
    </Pressable>
  );
}

/** Players who keep their stats to themselves: username and nights, no numbers. */
export function HiddenPlayers({ players }: { players: GroupBoard['hidden'] }) {
  return (
    <>
      {players.map((p, i) => (
        <Pressable
          key={p.who}
          accessibilityRole={p.userId ? 'button' : undefined}
          accessibilityLabel={`${p.name}, ${nightsText(p.nights)}, stats private`}
          accessible
          disabled={!p.userId}
          onPress={() => p.userId && openProfile(p.userId)}
          style={({ pressed }) => [styles.row, i > 0 && styles.divider, pressed && styles.pressed]}
        >
          <Avatar name={p.username ?? p.name} path={p.avatar} size={36} />
          <View style={styles.who}>
            <Text style={styles.name} numberOfLines={1}>
              {p.name}
            </Text>
            <Text style={styles.sub}>{nightsText(p.nights)}</Text>
          </View>
          <Badge title="Stats private" tone="muted" />
        </Pressable>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 4, paddingVertical: space.sm + 2 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  pressed: { opacity: 0.6 },
  place: { color: colors.muted, fontSize: 16, fontWeight: '800', minWidth: 18, textAlign: 'center', fontVariant: ['tabular-nums'] },
  gold: { color: colors.accent },
  who: { flex: 1, gap: 2, minWidth: 0 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { color: colors.text, fontSize: 16, fontWeight: '600', flexShrink: 1 },
  tier: { fontSize: 13 },
  move: { fontSize: 13, fontWeight: '800' },
  sub: { color: colors.muted, fontSize: 13.5 },
  money: { color: colors.text, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
