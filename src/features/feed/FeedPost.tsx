import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import type { FeedPlayer, FeedPost as Post } from '../../api/feed';
import { getGame } from '../../games/registry';
import { formatMoney, moneyTone } from '../../lib/money';
import { pickResult } from '../../lib/results';
import { sessionTitle } from '../../lib/sessionTitle';
import { formatDuration, formatSessionTimes } from '../../lib/time';
import { Avatar } from '../../ui/Avatar';
import { Card } from '../../ui/Card';
import { ProfileLink } from '../../ui/ProfileLink';
import { colors, radius, space } from '../../ui/theme';
import { recapFromPost, recapSubtitle } from '../recap/recap';
import { useRecapShare } from '../recap/RecapCard';
import { inOutText } from './inOut';
import { PhotoCarousel, type CarouselPhoto } from './PhotoCarousel';
import { photoOptions } from './photoActions';
import { PostActions, PostHeader, postDate, StatRow, type Stat } from './PostParts';

interface Props {
  post: Post;
  urls: Record<string, string>;
  myUserId: string | null;
  onChange(): void;
}

/**
 * One feed post. A player's own post ('person') reads like a social media post: their
 * picture and name, the title they gave it, their caption, their numbers, photos, and
 * likes and comments. A group's post of a whole session ('group') is a *session recap*:
 * the group's picture with a Session recap tag, the pot and players, and everyone ranked.
 */
export function FeedPost(props: Props) {
  return props.post.kind === 'person' ? <PlayerPost {...props} /> : <RecapPost {...props} />;
}

function photosOf(post: Post, urls: Record<string, string>, myUserId: string | null, onChange: () => void, labelled: boolean): CarouselPhoto[] {
  return post.players.flatMap((p) =>
    p.photos.flatMap((ph) =>
      urls[ph.path]
        ? [
            {
              key: ph.id,
              url: urls[ph.path],
              label: labelled ? (p.username ? `@${p.username}` : p.name) : null,
              onLongPress: photoOptions({ ...ph, userId: p.userId }, { userId: myUserId, isHost: false }, onChange),
            },
          ]
        : [],
    ),
  );
}

/** "2h 15m" when the session has real times; a log typed in without times has none. */
function timePlayed(post: Post): Stat[] {
  return post.endedAt && post.endedAt !== post.startedAt
    ? [
        {
          label: 'Time played',
          value: formatDuration(post.startedAt, post.endedAt),
        },
      ]
    : [];
}

/** Each game's labelled numbers for one player, from its plug-in. */
function gameStats(player: Pick<FeedPlayer, 'details' | 'results'>, currency: string): Stat[] {
  return Object.entries(player.details).flatMap(([kind, detail]) => {
    try {
      return getGame(kind).postStats?.(detail, currency, player.results[kind] ?? 0) ?? [];
    } catch {
      return []; // a game this version of the app doesn't know
    }
  });
}

function useShare(post: Post, title: string) {
  // The recap card is drawn from the post's own numbers, so it fixes itself if the host
  // changes one, and shows the same redactions.
  const recap = recapFromPost(post);
  const header = {
    title,
    subtitle: recapSubtitle(post.groupName, post.startedAt, post.endedAt),
  };
  const share = useRecapShare(recap, header, post.currency);
  return { canShare: !!recap, ...share };
}

function PlayerPost({ post, urls, myUserId, onChange }: Props) {
  const player = post.players[0];
  const sessionName = sessionTitle({ name: post.name }, post.fallbackName);
  const title = player?.title || sessionName;
  const share = useShare(post, sessionName);
  if (!player) return null;

  const result = pickResult(player.results, 'combined');
  const stats = gameStats(player, post.currency);
  // Games that show a cash-out colour it; anything else gets the result spelled out.
  const hasTone = stats.some((s) => s.tone !== undefined);
  const allStats: Stat[] = [
    ...stats,
    ...(hasTone || stats.length === 0
      ? []
      : [
          {
            label: 'Result',
            value: formatMoney(result, post.currency, { sign: true }),
            tone: moneyTone(result),
          },
        ]),
    ...timePlayed(post),
  ].slice(0, 3);
  const where = post.isPersonal ? 'Personal log' : post.groupName;
  const others = post.others ?? [];

  return (
    <Card onPress={post.sessionId ? () => router.push(`/session/${post.sessionId}`) : undefined} label={post.sessionId ? `Open ${title}` : undefined}>
      <PostHeader
        avatarName={player.name}
        avatarPath={player.avatar}
        name={
          <ProfileLink userId={player.userId === myUserId ? null : player.userId} name={player.name}>
            {player.username ?? player.name}
          </ProfileLink>
        }
        sub={[postDate(post.startedAt), where].filter(Boolean).join(' · ')}
      />
      <Text style={styles.title}>{title}</Text>
      {player.title && player.title !== sessionName ? <Text style={styles.session}>{sessionName}</Text> : null}
      {player.log ? <Text style={styles.caption}>{player.log}</Text> : null}
      <StatRow stats={allStats} />
      <PhotoCarousel photos={photosOf(post, urls, myUserId, onChange, false)} />
      {share.offscreen}
      {others.length > 0 ? (
        <View style={styles.table}>
          <Text style={styles.tableHead}>{`At the table · ${post.playerCount} players`}</Text>
          {others.map((o) => {
            const r = pickResult(o.results, 'combined');
            const tone = moneyTone(r);
            const detail = inOutText(o.details, post.currency);
            return (
              <View key={o.name} style={styles.line}>
                <Text style={styles.otherName} numberOfLines={1}>
                  {o.name}
                  {detail ? <Text style={styles.detail}>{`  ${detail}`}</Text> : null}
                </Text>
                <Text style={[styles.otherResult, tone && { color: colors[tone] }]}>{formatMoney(r, post.currency, { sign: true })}</Text>
              </View>
            );
          })}
        </View>
      ) : null}
      <PostActions post={post} onShare={share.canShare ? share.open : undefined} />
    </Card>
  );
}

function RecapPost({ post, urls, myUserId, onChange }: Props) {
  const title = sessionTitle({ name: post.name }, post.fallbackName);
  const share = useShare(post, title);
  const recap = recapFromPost(post);
  const players = [...post.players].sort((a, b) => pickResult(b.results, 'combined') - pickResult(a.results, 'combined'));
  const stats: Stat[] = [
    ...(recap?.potCents ? [{ label: 'Pot', value: formatMoney(recap.potCents, post.currency) }] : []),
    { label: 'Players', value: String(post.playerCount) },
    ...timePlayed(post),
  ];
  const groupName = post.groupName ?? post.fallbackName;

  return (
    <Card onPress={post.sessionId ? () => router.push(`/session/${post.sessionId}`) : undefined} label={post.sessionId ? `Open ${title}` : undefined}>
      <PostHeader
        avatarName={groupName}
        avatarPath={post.groupAvatar}
        bucket="group-pictures"
        name={groupName}
        badge="Session recap"
        sub={formatSessionTimes(post.startedAt, post.endedAt)}
      />
      <Text style={styles.title}>{title}</Text>
      <StatRow stats={stats} />
      <View style={styles.board}>
        {players.map((p, i) => {
          const result = pickResult(p.results, 'combined');
          const tone = moneyTone(result);
          const detail = inOutText(p.details, post.currency);
          return (
            <View key={p.userId ?? p.name} style={[styles.rank, i > 0 && styles.rankDivider]}>
              <Text style={[styles.place, i === 0 && result > 0 && styles.first]}>{i + 1}</Text>
              <Avatar name={p.name} path={p.avatar} size={32} />
              <View style={styles.rankText}>
                <View style={styles.line}>
                  <ProfileLink userId={p.userId === myUserId ? null : p.userId} name={p.name} style={styles.playerName}>
                    {p.username ? `${p.name} (@${p.username})` : p.name}
                  </ProfileLink>
                  <Text style={[styles.result, tone && { color: colors[tone] }]}>{formatMoney(result, post.currency, { sign: true })}</Text>
                </View>
                {detail ? <Text style={styles.detail}>{detail}</Text> : null}
                {p.title ? <Text style={styles.playerTitle}>{p.title}</Text> : null}
                {p.log ? <Text style={styles.log}>{p.log}</Text> : null}
              </View>
            </View>
          );
        })}
      </View>
      <PhotoCarousel photos={photosOf(post, urls, myUserId, onChange, true)} />
      {share.offscreen}
      <PostActions post={post} onShare={share.canShare ? share.open : undefined} />
    </Card>
  );
}

const styles = StyleSheet.create({
  title: {
    color: colors.text,
    fontSize: 22,
    fontWeight: '800',
    marginTop: space.xs,
  },
  session: { color: colors.muted, fontSize: 13, marginTop: -space.xs },
  caption: { color: colors.text, fontSize: 16, lineHeight: 22 },
  line: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: space.sm,
  },
  detail: { color: colors.muted, fontSize: 13, fontWeight: '400' },
  table: {
    gap: 2,
    padding: space.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.background,
  },
  tableHead: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  otherName: { color: colors.muted, fontWeight: '600', flexShrink: 1 },
  otherResult: { color: colors.muted, fontVariant: ['tabular-nums'] },
  board: {
    borderRadius: radius.sm,
    backgroundColor: colors.background,
    paddingHorizontal: space.sm,
  },
  rank: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.sm,
    paddingVertical: space.sm,
  },
  rankDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  place: {
    color: colors.muted,
    fontSize: 15,
    fontWeight: '800',
    width: 18,
    textAlign: 'center',
    paddingTop: 6,
  },
  first: { color: colors.accent },
  rankText: { flex: 1, gap: 2 },
  playerName: { color: colors.text, fontWeight: '600', flexShrink: 1 },
  result: {
    color: colors.text,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  playerTitle: { color: colors.text, fontWeight: '700' },
  log: { color: colors.text, fontStyle: 'italic' },
});
