import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import type { FeedPost as Post } from '../../api/feed';
import { formatMoney, moneyTone } from '../../lib/money';
import { pickResult } from '../../lib/results';
import { sessionTitle } from '../../lib/sessionTitle';
import { formatSessionTimes } from '../../lib/time';
import { Card } from '../../ui/Card';
import { recapFromPost, recapSubtitle } from '../recap/recap';
import { RecapSlide, useRecapShare } from '../recap/RecapCard';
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

  // The recap is the first slide, ahead of everyone's photos. It's drawn from the post's own
  // numbers, so it fixes itself if the host changes one, and shows the same redactions.
  const recap = recapFromPost(post);
  const header = { title, subtitle: recapSubtitle(post.groupName, post.startedAt, post.endedAt) };
  const share = useRecapShare(recap, header, post.currency);

  return (
    <Card onPress={post.sessionId ? () => router.push(`/session/${post.sessionId}`) : undefined} label={post.sessionId ? `Open ${title}` : undefined}>
      <Text style={styles.title}>
        {title}
        <Text style={styles.sub}>{`  ${formatSessionTimes(post.startedAt, post.endedAt)}`}</Text>
      </Text>
      <Text style={styles.sub}>
        {post.isPersonal ? 'Personal' : [post.groupName, `${post.playerCount} players`].filter(Boolean).join(' · ')}
      </Text>
      <PhotoCarousel
        photos={photos}
        lead={recap ? (size) => <RecapSlide key="recap" recap={recap} header={header} currency={post.currency} size={size} onShare={share.open} /> : undefined}
      />
      {share.offscreen}
      {players.map((p) => {
        const detail = inOutText(p.details, post.currency);
        const result = pickResult(p.results, 'combined');
        const tone = moneyTone(result);
        return (
          <View key={p.userId ?? p.name} style={styles.player}>
            <View style={styles.line}>
              <Text style={styles.name}>{p.username ? `${p.name} (@${p.username})` : p.name}</Text>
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
