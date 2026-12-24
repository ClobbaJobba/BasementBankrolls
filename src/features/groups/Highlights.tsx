import { Pressable, StyleSheet, Text, View } from 'react-native';

import { getGroupBoard, getGroupRivalry, type GroupBoard, type GroupRivalry, type Season } from '../../api/groupPage';
import { formatMoney, moneyTone } from '../../lib/money';
import { ordinal } from '../../lib/ordinal';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { Card } from '../../ui/Card';
import { SkeletonCard } from '../../ui/Skeleton';
import { ErrorView } from '../../ui/StateViews';
import { ProfileLink } from '../../ui/ProfileLink';
import { colors, space } from '../../ui/theme';
import { BoardLine } from './BoardLine';
import { GroupNightPosts } from './GroupNightPosts';
import { ALL_TIME, gapText, nightsText, rivalryText, seasonSpan, seasonWeek } from './seasons';

/** How many nights show here before "See all nights". */
const LATEST = 3;

/**
 * The first tab of a group's page: your own season (when you play there), the season race's top
 * three, the rivalry of the week, and the latest nights as photo posts. With no season on, the
 * same cards cover all time.
 */
export function Highlights({
  groupId,
  currency,
  season,
  myId,
  version,
  onLeaderboard,
  onNights,
  onMyHistory,
}: {
  groupId: string;
  currency: string;
  /** The season on now, or null. */
  season: Season | null;
  /** Set for a member, for "Your season". */
  myId?: string;
  version?: number;
  onLeaderboard(): void;
  onNights(): void;
  onMyHistory?: () => void;
}) {
  const now = new Date();
  const state = useAsync(async () => {
    const span = season ? seasonSpan(season) : ALL_TIME;
    const [board, rivalry] = await Promise.all([getGroupBoard(groupId, span), getGroupRivalry(groupId, span).catch(() => null)]);
    // Early in a season nobody has shared three nights yet: show the all-time one.
    const older = !rivalry && season ? await getGroupRivalry(groupId, ALL_TIME).catch(() => null) : null;
    return { board, rivalry: rivalry ?? older, thisSeason: !!rivalry && !!season };
  }, [groupId, season?.id, season?.startsAt, season?.endsAt, version]);

  if (!state.data) return state.error ? <ErrorView onRetry={state.reload} /> : <SkeletonCard lines={3} block={0} />;
  const { board, rivalry, thisSeason } = state.data;
  const when = season ? seasonWeek(season, now) : 'All time';
  // When you only see your own numbers there's no race to show.
  const race = board.view === 'own' ? [] : board.rows.slice(0, 3);
  return (
    <>
      {myId ? <YourSeason board={board} myId={myId} currency={currency} title={season ? 'Your season' : 'Your results'} when={when} onPress={onMyHistory} /> : null}
      {race.length > 0 ? (
        <Card>
          <CardHead title={season ? 'Season race' : 'Leaderboard'} right={myId ? null : when} onPress={onLeaderboard} label="Open the leaderboard" />
          <View>
            {race.map((r, i) => (
              <BoardLine key={r.who} row={r} currency={currency} isMe={!!myId && r.userId === myId} showMove first={i === 0} />
            ))}
          </View>
        </Card>
      ) : season && board.view !== 'own' ? (
        <Card>
          <CardHead title="Season race" right={when} />
          <Text style={styles.text}>No results to show yet this season.</Text>
        </Card>
      ) : null}
      {rivalry ? <RivalryCard rivalry={rivalry} when={thisSeason ? 'This season' : 'All time'} /> : null}
      <GroupNightPosts groupId={groupId} limit={LATEST} version={version} onMore={onNights} />
    </>
  );
}

function YourSeason({ board, myId, currency, title, when, onPress }: { board: GroupBoard; myId: string; currency: string; title: string; when: string; onPress?: () => void }) {
  const me = board.rows.find((r) => r.userId === myId);
  if (!me) return null;
  const tone = me.cents === null ? null : moneyTone(me.cents);
  const gap = gapText(board.rows, me.who);
  return (
    <Card>
      <CardHead title={title} right={when} onPress={onPress} label="Your history here" />
      <View style={styles.stats}>
        {me.place === null ? null : <Stat value={ordinal(me.place)} label={`of ${board.rows.length} ${board.rows.length === 1 ? 'player' : 'players'}`} />}
        <Stat value={formatMoney(me.cents ?? 0, currency, { sign: true })} color={tone ? colors[tone] : undefined} label={nightsText(me.nights)} />
        {gap ? <Stat value={formatMoney(gap.cents, currency)} label={gap.text} /> : null}
      </View>
    </Card>
  );
}

function RivalryCard({ rivalry, when }: { rivalry: GroupRivalry; when: string }) {
  const { a, b } = rivalry;
  return (
    <Card>
      <CardHead title="Rivalry of the week" right={when} />
      <View style={styles.rivals}>
        <Side side={a} />
        <Text style={styles.score}>{`${a.wins} – ${b.wins}`}</Text>
        <Side side={b} />
      </View>
      {a.wins + b.wins > 0 ? (
        <View style={styles.bar} accessible={false}>
          <View style={{ flex: a.wins, backgroundColor: colors.win }} />
          <View style={{ flex: b.wins, backgroundColor: colors.loss }} />
        </View>
      ) : null}
      <Text style={styles.text}>{rivalryText(rivalry)}</Text>
    </Card>
  );
}

function Side({ side }: { side: GroupRivalry['a'] }) {
  return (
    <View style={styles.side}>
      <Avatar name={side.name} path={side.avatar} size={50} />
      <ProfileLink userId={side.userId} name={side.name} style={styles.sideName} />
    </View>
  );
}

/** A small gold heading with something grey on the right, and a chevron when it opens something. */
function CardHead({ title, right, onPress, label }: { title: string; right?: string | null; onPress?: () => void; label?: string }) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'header'}
      accessibilityLabel={onPress ? label : undefined}
      disabled={!onPress}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.head, pressed && styles.pressed]}
    >
      <Text style={styles.heading}>{title}</Text>
      <Text style={styles.when}>{[right, onPress ? '›' : null].filter(Boolean).join('  ')}</Text>
    </Pressable>
  );
}

function Stat({ value, label, color }: { value: string; label: string; color?: string }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, color ? { color } : null]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={styles.statLabel} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: space.sm },
  pressed: { opacity: 0.6 },
  heading: { color: colors.accent, fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6 },
  when: { color: colors.muted, fontSize: 14, flexShrink: 1 },
  stats: { flexDirection: 'row', gap: space.md },
  stat: { flex: 1, gap: 2 },
  statValue: { color: colors.text, fontSize: 19, fontWeight: '800', fontVariant: ['tabular-nums'] },
  statLabel: { color: colors.muted, fontSize: 13.5 },
  rivals: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  side: { flex: 1, alignItems: 'center', gap: 6 },
  score: { color: colors.text, fontSize: 28, fontWeight: '800', fontVariant: ['tabular-nums'] },
  sideName: { color: colors.text, fontSize: 15, fontWeight: '700' },
  bar: { flexDirection: 'row', height: 7, gap: 3, borderRadius: 4, overflow: 'hidden' },
  text: { color: colors.muted, fontSize: 14, lineHeight: 20 },
});
