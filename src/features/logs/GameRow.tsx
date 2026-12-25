import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { FeedPost } from '../../api/feed';
import { formatMoney, moneyTone } from '../../lib/money';
import { sessionTitle } from '../../lib/sessionTitle';
import { Badge } from '../../ui/Badge';
import { colors, radius, space } from '../../ui/theme';
import { inOutText } from '../feed/inOut';
import { resultIn } from './months';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const playersText = (n: number) => `${n} ${n === 1 ? 'player' : 'players'}`;

/** What a row says about a past game. */
export interface GameRowText {
  startedAt: string;
  title: string;
  line: string;
  /** The result, or null when there isn't one to show. */
  cents: number | null;
  currency: string;
}

/**
 * A post as a row, with one player's result. For a game they didn't play, the line is how many
 * people did. On a group's own page the group's name is left out.
 */
export function gameRow(post: FeedPost, userId: string, showGroup = true): GameRowText {
  const player = post.players.find((p) => p.userId === userId && !p.statsHidden);
  return {
    startedAt: post.startedAt,
    title: sessionTitle({ name: post.name }, post.fallbackName),
    line: [player ? inOutText(player.details, post.currency) : playersText(post.playerCount), post.isPersonal || !showGroup ? null : post.groupName].filter(Boolean).join(' · '),
    cents: resultIn(post, userId),
    currency: post.currency,
  };
}

/**
 * A past game as a short row, the same wherever games are listed: its day, name, line and result.
 * Tapping it opens the full post underneath (`children`, drawn only while open), and again closes it.
 */
export function GameRow({ game, badge, first, children }: { game: GameRowText; badge?: ReactNode; first: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const at = new Date(game.startedAt);
  const day = DAYS[at.getDay()];
  const result = game.cents === null ? '' : formatMoney(game.cents, game.currency, { sign: true });
  const tone = game.cents === null ? null : moneyTone(game.cents);
  return (
    <View style={!first && styles.divider}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[game.title, `${day} ${at.getDate()}`, result].filter(Boolean).join(', ')}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((o) => !o)}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        <View style={styles.date}>
          <Text style={styles.day}>{day}</Text>
          <Text style={styles.number}>{String(at.getDate())}</Text>
        </View>
        <View style={styles.names}>
          <View style={styles.nameLine}>
            <Text style={styles.name} numberOfLines={1}>
              {game.title}
            </Text>
            {badge}
          </View>
          {game.line ? (
            <Text style={styles.line} numberOfLines={1}>
              {game.line}
            </Text>
          ) : null}
        </View>
        <Text style={[styles.result, tone ? { color: colors[tone] } : null]}>{result}</Text>
        <Text style={styles.chevron}>{open ? '⌄' : '›'}</Text>
      </Pressable>
      {open ? <View style={styles.post}>{children}</View> : null}
    </View>
  );
}

/** A post's row, with an Outside or Hosted badge. */
export function PostRow({ post, userId, showGroup, hosted, first, children }: { post: FeedPost; userId: string; showGroup?: boolean; hosted: boolean; first: boolean; children: ReactNode }) {
  return (
    <GameRow
      game={gameRow(post, userId, showGroup)}
      badge={post.isPersonal ? <Badge title="Outside" tone="muted" /> : hosted ? <Badge title="Hosted" /> : null}
      first={first}
    >
      {children}
    </GameRow>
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
