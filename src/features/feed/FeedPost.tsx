import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import type { FeedPost as Post } from '../../api/feed';
import { formatMoney, moneyTone } from '../../lib/money';
import { pickResult } from '../../lib/results';
import { sessionTitle } from '../../lib/sessionTitle';
import { formatSessionTimes } from '../../lib/time';
import { Card } from '../../ui/Card';
import { recapFromPost, recapSubtitle } from '../recap/recap';
import { useRecapShare } from '../recap/RecapCard';
import { IconButton } from '../../ui/IconButton';
import { ProfileLink } from '../../ui/ProfileLink';
import { colors, space } from '../../ui/theme';
import { inOutText } from './inOut';
import { PhotoCarousel } from './PhotoCarousel';
import { photoOptions } from './photoActions';

/** One feed post: the session's name, each player's result and log, and everyone's photos. */
export function FeedPost({
  post,
  urls,
  myUserId,
  onChange,
}: {
  post: Post;
  urls: Record<string, string>;
  myUserId: string | null;
  onChange(): void;
}) {
  const money = (c: number) => formatMoney(c, post.currency, { sign: true });
  const title = sessionTitle({ name: post.name }, post.fallbackName);
  const players = [...post.players].sort((a, b) => pickResult(b.results, 'combined') - pickResult(a.results, 'combined'));
  const photos = post.players.flatMap((p) =>
    p.photos.flatMap((ph) =>
      urls[ph.path]
        ? [
            {
              key: ph.id,
              url: urls[ph.path],
              label: p.username ? `@${p.username}` : p.name,
              onLongPress: photoOptions({ ...ph, userId: p.userId }, { userId: myUserId, isHost: false }, onChange),
            },
          ]
        : [],
    ),
  );

  // The share icon in the post's top right sends the recap card (Lucas, 2026-12-17: not a
  // carousel slide). It's drawn from the post's own numbers, so it fixes itself if the host
  // changes one, and shows the same redactions.
  const recap = recapFromPost(post);
  const header = { title, subtitle: recapSubtitle(post.groupName, post.startedAt, post.endedAt) };
  const share = useRecapShare(recap, header, post.currency);

  return (
    <Card onPress={post.sessionId ? () => router.push(`/session/${post.sessionId}`) : undefined} label={post.sessionId ? `Open ${title}` : undefined}>
      <View style={styles.head}>
        <Text style={[styles.title, styles.headText]}>
          {title}
          <Text style={styles.sub}>{`  ${formatSessionTimes(post.startedAt, post.endedAt)}`}</Text>
        </Text>
        {recap ? <IconButton symbol="square.and.arrow.up" fallback="⇪" label="Share recap" onPress={share.open} size={20} /> : null}
      </View>
      <Text style={styles.sub}>
        {post.isPersonal ? 'Personal' : [post.groupName, `${post.playerCount} players`].filter(Boolean).join(' · ')}
      </Text>
      <PhotoCarousel photos={photos} />
      {share.offscreen}
      {players.map((p) => {
        const detail = inOutText(p.details, post.currency);
        const result = pickResult(p.results, 'combined');
        const tone = moneyTone(result);
        return (
          <View key={p.userId ?? p.name} style={styles.player}>
            <View style={styles.line}>
              <ProfileLink userId={p.userId === myUserId ? null : p.userId} name={p.name} style={styles.name}>
                {p.username ? `${p.name} (@${p.username})` : p.name}
              </ProfileLink>
              <Text style={[styles.result, tone && { color: colors[tone] }]}>{money(result)}</Text>
            </View>
            {detail ? <Text style={styles.sub}>{detail}</Text> : null}
            {p.log ? <Text style={styles.log}>{p.log}</Text> : null}
          </View>
        );
      })}
      {(post.others ?? []).map((o) => {
        const result = pickResult(o.results, 'combined');
        const tone = moneyTone(result);
        return (
          <View key={o.name} style={styles.other}>
            <View style={styles.line}>
              <Text style={styles.otherName}>{o.name}</Text>
              <Text style={[styles.otherResult, tone && { color: colors[tone] }]}>{money(result)}</Text>
            </View>
            {inOutText(o.details, post.currency) ? <Text style={styles.sub}>{inOutText(o.details, post.currency)}</Text> : null}
          </View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  headText: { flex: 1 },
  title: { color: colors.text, fontSize: 18, fontWeight: '700' },
  sub: { color: colors.muted, fontSize: 13, fontWeight: '400' },
  player: { paddingTop: space.sm, gap: 2 },
  line: { flexDirection: 'row', justifyContent: 'space-between' },
  name: { color: colors.text, fontWeight: '600' },
  result: { color: colors.text, fontWeight: '700', fontVariant: ['tabular-nums'] },
  log: { color: colors.text, fontStyle: 'italic' },
  other: { paddingTop: space.xs, gap: 2 },
  otherName: { color: colors.muted, fontWeight: '600' },
  otherResult: { color: colors.muted, fontVariant: ['tabular-nums'] },
});
