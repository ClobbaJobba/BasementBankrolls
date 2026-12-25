import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { FeedPost } from '../../api/feed';
import { formatMoney, moneyTone } from '../../lib/money';
import { pickResult } from '../../lib/results';
import { sessionTitle } from '../../lib/sessionTitle';
import { Badge } from '../../ui/Badge';
import { colors, radius, space } from '../../ui/theme';
import { inOutText } from '../feed/inOut';

const playersText = (n: number) => `${n} ${n === 1 ? 'player' : 'players'}`;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * What a row says about a past game: its day, name, line and your result. For a game you didn't
 * play, the line is how many people did. On a group's own page the group's name is left out.
 */
export function gameRow(post: FeedPost, userId: string, showGroup = true) {
  const at = new Date(post.startedAt);
  const me = post.players.find((p) => p.userId === userId);
  const result = me ? pickResult(me.results, 'combined') : null;
  return {
    day: DAYS[at.getDay()],
    date: String(at.getDate()),
    title: sessionTitle({ name: post.name }, post.fallbackName),
    line: [me ? inOutText(me.details, post.currency) : playersText(post.playerCount), post.isPersonal || !showGroup ? null : post.groupName].filter(Boolean).join(' · '),
    result: result === null ? '' : formatMoney(result, post.currency, { sign: true }),
    tone: result === null ? null : moneyTone(result),
  };
}

/** A past game as a short row. Tapping it opens the full post underneath (`children`), and again closes it. */
export function GameRow({
  post,
  userId,
  showGroup,
  hosted,
  first,
  children,
}: {
  post: FeedPost;
  userId: string;
  showGroup?: boolean;
  hosted: boolean;
  first: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const r = gameRow(post, userId, showGroup);
  return (
    <View style={!first && styles.divider}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[r.title, `${r.day} ${r.date}`, r.result].filter(Boolean).join(', ')}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((o) => !o)}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        <View style={styles.date}>
          <Text style={styles.day}>{r.day}</Text>
          <Text style={styles.number}>{r.date}</Text>
        </View>
        <View style={styles.names}>
          <View style={styles.nameLine}>
            <Text style={styles.name} numberOfLines={1}>
              {r.title}
            </Text>
            {post.isPersonal ? <Badge title="Outside" tone="muted" /> : hosted ? <Badge title="Hosted" /> : null}
          </View>
          {r.line ? (
            <Text style={styles.line} numberOfLines={1}>
              {r.line}
            </Text>
          ) : null}
        </View>
        <Text style={[styles.result, r.tone ? { color: colors[r.tone] } : null]}>{r.result}</Text>
        <Text style={styles.chevron}>{open ? '⌄' : '›'}</Text>
      </Pressable>
      {open ? <View style={styles.post}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 4, paddingVertical: space.sm + 2 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  pressed: { opacity: 0.6 },
  date: { width: 44, alignItems: 'center', paddingVertical: 5, borderRadius: radius.sm, backgroundColor: colors.background },
  day: { color: colors.accent, fontSize: 10.5, fontWeight: '800', letterSpacing: 0.5, textTransform: 'uppercase' },
  number: { color: colors.text, fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] },
  names: { flex: 1, gap: 2 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  name: { color: colors.text, fontSize: 16, fontWeight: '600', flexShrink: 1 },
  line: { color: colors.muted, fontSize: 13, fontVariant: ['tabular-nums'] },
  result: { color: colors.text, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  chevron: { color: colors.muted, fontSize: 20, width: 14, textAlign: 'center' },
  post: { paddingBottom: space.md },
});
