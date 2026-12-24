import { router } from 'expo-router';
import { StyleSheet, Text } from 'react-native';

import type { FeedPlayer, FeedPost as Post } from '../../api/feed';
import { getGame } from '../../games/registry';
import { formatMoney, moneyTone } from '../../lib/money';
import { ordinal } from '../../lib/ordinal';
import { pickResult } from '../../lib/results';
import { sessionTitle } from '../../lib/sessionTitle';
import { formatDuration, formatSessionTimes } from '../../lib/time';
import { Card } from '../../ui/Card';
import { ProfileLink } from '../../ui/ProfileLink';
import { colors, space } from '../../ui/theme';
import { recapFromPost, recapSubtitle } from '../recap/recap';
import { useRecapShare } from '../recap/RecapCard';
import { inOutText } from './inOut';
import { PhotoCarousel, type CarouselPhoto } from './PhotoCarousel';
import { photoOptions } from './photoActions';
import { inOrder } from './places';
import { GroupLink, PlayerBoard, PostActions, PostHeader, postDate, StatRow, type BoardRow, type Stat } from './PostParts';

interface Props {
  post: Post;
  urls: Record<string, string>;
  myUserId: string | null;
  onChange(): void;
  /**
   * Tags a player's post as a "Session" (from a group's game) or a "Personal log", so they
   * read apart like the feed's session recaps. You > Sessions, which only has your own posts, sets it.
   */
  tagKind?: boolean;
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

function PlayerPost({ post, urls, myUserId, onChange, tagKind }: Props) {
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
  const others = post.others ?? [];
  const openSession = post.sessionId ? () => router.push(`/session/${post.sessionId}`) : undefined;
  const badge = post.isPersonal ? 'Personal log' : tagKind ? 'Session' : undefined;

  return (
    <Card onPress={openSession} label={post.sessionId ? `Open ${title}` : undefined}>
      <PostHeader
        avatarName={player.name}
        avatarPath={player.avatar}
        name={
          <ProfileLink userId={player.userId === myUserId ? null : player.userId} name={player.name}>
            {player.username ?? player.name}
          </ProfileLink>
        }
        badge={badge}
        badgeTone={post.isPersonal ? 'muted' : 'accent'}
        sub={
          <>
            {postDate(post.startedAt)}
            {post.groupName ? ' · ' : null}
            {post.groupName ? <GroupLink groupId={post.groupId} name={post.groupName} style={styles.groupLink} /> : null}
          </>
        }
      />
      <Text style={styles.title}>{title}</Text>
      {player.title && player.title !== sessionName ? <Text style={styles.session}>{sessionName}</Text> : null}
      {player.log ? <Text style={styles.caption}>{player.log}</Text> : null}
      <StatRow stats={allStats} />
      <PhotoCarousel photos={photosOf(post, urls, myUserId, onChange, false)} />
      {share.offscreen}
      <PlayerBoard
        heading={`At the table · ${post.playerCount} players`}
        onPressRow={openSession}
        rows={others.map((o, n) => {
          const r = pickResult(o.results, 'combined');
          return {
            key: o.userId ?? `${o.name}:${n}`,
            name: o.name,
            userId: o.userId === myUserId ? null : o.userId,
            username: o.username,
            avatar: o.avatar,
            detail: inOutText(o.details, post.currency),
            ...resultCell(o, r, post.currency),
            // This list isn't in order, so a place you can see goes where the result would.
            ...(o.statsHidden && o.place ? { result: ordinal(o.place) } : {}),
          };
        })}
      />
      <PostActions post={post} onShare={share.canShare ? share.open : undefined} />
    </Card>
  );
}

/** A player's result, or "Private" / nothing when it's hidden from you. */
function resultCell(p: Pick<FeedPlayer, 'statsHidden'>, cents: number, currency: string): Pick<BoardRow, 'result' | 'tone'> {
  if (p.statsHidden) return { result: p.statsHidden === 'private' ? 'Private' : '' };
  return { result: formatMoney(cents, currency, { sign: true }), tone: moneyTone(cents) };
}

function RecapPost({ post, urls, myUserId, onChange }: Props) {
  const title = sessionTitle({ name: post.name }, post.fallbackName);
  const share = useShare(post, title);
  const recap = recapFromPost(post);
  const stats: Stat[] = [
    ...(recap?.potCents ? [{ label: 'Pot', value: formatMoney(recap.potCents, post.currency) }] : []),
    { label: 'Players', value: String(post.playerCount) },
    ...timePlayed(post),
  ];
  const groupName = post.groupName ?? post.fallbackName;
  const openSession = post.sessionId ? () => router.push(`/session/${post.sessionId}`) : undefined;

  return (
    <Card onPress={openSession} label={post.sessionId ? `Open ${title}` : undefined}>
      <PostHeader
        avatarName={groupName}
        avatarPath={post.groupAvatar}
        bucket="group-pictures"
        name={<GroupLink groupId={post.groupId} name={groupName} />}
        badge="Session recap"
        sub={formatSessionTimes(post.startedAt, post.endedAt)}
      />
      <Text style={styles.title}>{title}</Text>
      <StatRow stats={stats} />
      <PlayerBoard
        ranked
        onPressRow={openSession}
        rows={inOrder(post.players).map(({ player: p, place }) => {
          const result = pickResult(p.results, 'combined');
          return {
            key: p.userId ?? p.name,
            place,
            name: p.name,
            userId: p.userId === myUserId ? null : p.userId,
            username: p.username,
            avatar: p.avatar,
            detail: inOutText(p.details, post.currency),
            ...resultCell(p, result, post.currency),
            title: p.title,
            log: p.log,
          };
        })}
      />
      <PhotoCarousel photos={photosOf(post, urls, myUserId, onChange, false)} />
      {share.offscreen}
      <PostActions post={post} onShare={share.canShare ? share.open : undefined} />
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.text, fontSize: 22, fontWeight: '800', marginTop: space.xs },
  session: { color: colors.muted, fontSize: 13, marginTop: -space.xs },
  groupLink: { color: colors.text, fontWeight: '600' },
  caption: { color: colors.text, fontSize: 16, lineHeight: 22 },
});
