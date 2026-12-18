import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { blockUser, reportUser } from '../../api/account';
import {
  followUser,
  getProfileResults,
  getProfileTotals,
  getProfileView,
  removeFollower,
  unfollowUser,
  type ProfileView,
} from '../../api/people';
import { toApiError } from '../../api/rpc';
import { formatMoney, moneyTone } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { IconButton } from '../../ui/IconButton';
import { Screen } from '../../ui/Screen';
import { SegmentedTabs } from '../../ui/SegmentedTabs';
import { ErrorView, Loading } from '../../ui/StateViews';
import { Body } from '../../ui/Title';
import { colors, radius, space } from '../../ui/theme';
import { FeedList } from '../feed/FeedList';
import { summarize, type StatsSummary } from '../stats/statsSummary';
import { viewLabel } from '../stats/viewLabel';
import { profileTotalsByCurrency } from './profileTotals';

/**
 * The one connection button on someone's profile. Friends are people who follow each other,
 * so it's Follow, Follow back, Requested (waiting on a private profile), Following, or Friends ✓.
 */
export function followButton(view: Pick<ProfileView, 'following' | 'followsMe' | 'isFriend'>): {
  title: string;
  primary: boolean;
  action: 'follow' | 'withdraw' | 'unfollow';
} {
  if (view.isFriend) return { title: 'Friends ✓', primary: false, action: 'unfollow' };
  if (view.following === 'active') return { title: 'Following', primary: false, action: 'unfollow' };
  if (view.following === 'pending') return { title: 'Requested', primary: false, action: 'withdraw' };
  return { title: view.followsMe ? 'Follow back' : 'Follow', primary: true, action: 'follow' };
}

/** What the tabs under a profile's hero card switch between. */
export const PROFILE_TABS = ['stats', 'sessions'] as const;
export type ProfileTab = (typeof PROFILE_TABS)[number];
const tabName: Record<ProfileTab, string> = { stats: 'All-time stats', sessions: 'Sessions' };

/**
 * Someone's profile (or yours). The top: picture, name, @username, public or private, their
 * bio, and friend/follower/following counts, then the connection buttons and Compare with me
 * (or, on your own profile, Edit profile: picture, display name and bio).
 * Below, buttons switch between their all-time stats and their sessions, as far as you're
 * allowed to see (a private profile you don't follow shows neither).
 */
export function ProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useAsync(async () => {
    const view = await getProfileView(id);
    const [totals, results] =
      view.access === 'none' ? [[], []] : await Promise.all([getProfileTotals(id), getProfileResults(id)]);
    return { view, totals: profileTotalsByCurrency(totals), stats: summarize(results) };
  }, [id]);
  // Coming back from Edit profile (or anywhere else) shows what changed.
  useFocusEffect(
    useCallback(() => {
      void state.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<ProfileTab>('stats');

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) {
    return (
      <ErrorView
        message={toApiError(state.error).code === 'invalid_user' ? "This profile isn't available." : undefined}
        onRetry={state.reload}
      />
    );
  }
  const { view, totals, stats } = state.data;

  async function act(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
      await state.reload();
    } catch {
      Alert.alert('Something went wrong', 'Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  function moreActions() {
    Alert.alert(view.displayName, undefined, [
      ...(view.followsMe ? [{ text: 'Remove follower', onPress: () => void act(() => removeFollower(view.id)) }] : []),
      {
        text: 'Report',
        onPress: () =>
          Alert.prompt(`Report ${view.displayName}`, "What happened? We'll review it.", [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Send report', onPress: (reason?: string) => reason?.trim() && void act(() => reportUser(view.id, reason)) },
          ]),
      },
      {
        text: 'Block',
        style: 'destructive',
        onPress: () => void blockUser(view.id).then(() => router.back(), () => Alert.alert('Something went wrong')),
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  const button = followButton(view);
  function connect() {
    if (button.action === 'follow') void act(() => followUser(view.id));
    else if (button.action === 'withdraw') void act(() => unfollowUser(view.id));
    else
      Alert.alert(view.isFriend ? `Unfollow ${view.displayName}?` : `Stop following ${view.displayName}?`, view.isFriend ? "You won't be friends any more." : undefined, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Unfollow', style: 'destructive', onPress: () => void act(() => unfollowUser(view.id)) },
      ]);
  }

  return (
    <Screen scroll>
      <Stack.Screen
        options={{
          title: view.isMe ? 'Your profile' : `@${view.username}`,
          headerRight: view.isMe ? undefined : () => <IconButton symbol="ellipsis" fallback="•••" label="More" onPress={moreActions} size={20} />,
        }}
      />
      <View style={styles.hero}>
        <View style={styles.head}>
          <View style={styles.ring}>
            <Avatar name={view.displayName} path={view.avatarUrl} size={60} />
          </View>
          <View style={styles.flex}>
            <View style={styles.nameLine}>
              <Text style={styles.name} accessibilityRole="header" numberOfLines={1}>
                {view.displayName}
              </Text>
              <Text style={styles.badge}>{view.visibility === 'public' ? 'Public' : 'Private'}</Text>
            </View>
            <Text style={styles.detail}>{`@${view.username}${!view.isMe && view.followsMe && !view.isFriend ? ' · follows you' : ''}`}</Text>
          </View>
        </View>
        {view.bio ? <Text style={styles.bio}>{view.bio}</Text> : null}
        <View style={styles.counts}>
          <Count n={view.friendsCount} label="Friends" />
          <Count n={view.followersCount} label="Followers" divider />
          <Count n={view.followingCount} label="Following" divider />
        </View>
        {view.isMe ? (
          <Button title="Edit profile" variant="secondary" onPress={() => router.push('/account')} />
        ) : (
          <View style={styles.buttons}>
            <View style={styles.flex}>
              <Button title={button.title} variant={button.primary ? 'primary' : 'secondary'} onPress={connect} busy={busy} />
            </View>
            <View style={styles.flex}>
              <Button title="Compare with me" variant="secondary" onPress={() => router.push({ pathname: '/rival/[id]', params: { id: view.id } })} />
            </View>
          </View>
        )}
      </View>

      {view.access === 'none' ? (
        <Body muted>This profile is private. Follow them, and once they approve you can see their stats and sessions.</Body>
      ) : (
        <>
          <SegmentedTabs<ProfileTab> label="Show" tabs={PROFILE_TABS} value={tab} onChange={setTab} format={(t) => tabName[t]} />
          {tab === 'stats' ? (
            <>
              {stats.length === 0 ? <Body muted>No finished sessions yet.</Body> : null}
              {stats.map((st) => (
                <StatsCard
                  key={st.currency}
                  s={st}
                  byGame={totals.find((t) => t.currency === st.currency)?.byGame ?? {}}
                  showCurrency={stats.length > 1}
                />
              ))}
            </>
          ) : (
            // The same posts as the feed and Logs: their own post for each session they played.
            <FeedList view="people" userId={view.id} emptyText="No finished sessions yet." />
          )}
        </>
      )}
    </Screen>
  );
}

function Count({ n, label, divider }: { n: number; label: string; divider?: boolean }) {
  return (
    <View style={[styles.count, divider && styles.countDivider]}>
      <Text style={styles.countN}>{String(n)}</Text>
      <Text style={styles.countLabel}>{label}</Text>
    </View>
  );
}

/** Their all-time numbers in one currency: net (and per game type), then the same stats as the Stats tab. */
function StatsCard({ s, byGame, showCurrency }: { s: StatsSummary; byGame: Record<string, number>; showCurrency: boolean }) {
  const money = (c: number, sign = false) => formatMoney(c, s.currency, { sign });
  const games = Object.entries(byGame);
  const items: { label: string; value: string; cents?: number | null }[] = [
    { label: 'Total logged', value: money(s.stakeCents) },
    { label: 'Sessions played', value: String(s.sessions) },
    { label: 'Average buy-in', value: money(s.averageStakeCents) },
    { label: 'Hourly rate', value: s.hourlyCents === null ? '–' : `${money(s.hourlyCents, true)}/hr`, cents: s.hourlyCents },
    { label: 'Win rate', value: `${Math.round(s.winRate * 100)}%` },
    { label: 'Biggest win', value: s.biggestWinCents === null ? '–' : money(s.biggestWinCents, true), cents: s.biggestWinCents },
    { label: 'Biggest loss', value: s.biggestLossCents === null ? '–' : money(s.biggestLossCents, true), cents: s.biggestLossCents },
    { label: 'Longest win streak', value: `${s.longestWinStreak} ${s.longestWinStreak === 1 ? 'session' : 'sessions'}` },
    { label: 'Longest loss streak', value: `${s.longestLossStreak} ${s.longestLossStreak === 1 ? 'session' : 'sessions'}` },
    { label: 'Comeback rate', value: s.comebackRate === null ? '–' : `${Math.round(s.comebackRate * 100)}%` },
    { label: 'Most rebuys in a session', value: `${s.mostRebuys} ${s.mostRebuys === 1 ? 'rebuy' : 'rebuys'}` },
  ];
  const netTone = moneyTone(s.netCents);
  return (
    <View style={styles.hero}>
      <Text style={styles.statHead}>{showCurrency ? `Net profit · ${s.currency}` : 'Net profit'}</Text>
      <Text style={[styles.net, netTone && { color: colors[netTone] }]}>{money(s.netCents, true)}</Text>
      {games.length > 1 ? (
        <Text style={styles.statLabel}>{games.map(([k, c]) => `${viewLabel(k)} ${money(c, true)}`).join(' · ')}</Text>
      ) : null}
      <View style={styles.board}>
        {items.map((i, n) => {
          const tone = i.cents === undefined || i.cents === null ? undefined : moneyTone(i.cents);
          return (
            <View key={i.label} style={[styles.stat, n > 0 && styles.divider]}>
              <Text style={styles.statLabel}>{i.label}</Text>
              <Text style={[styles.statValue, tone && { color: colors[tone] }]}>{i.value}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    padding: space.md,
    gap: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  ring: { borderWidth: 2, borderColor: colors.accent, borderRadius: 999, padding: 1 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  name: { color: colors.text, fontSize: 20, fontWeight: '800', flexShrink: 1 },
  badge: {
    color: colors.accent,
    borderColor: colors.accent,
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 1,
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    overflow: 'hidden',
  },
  detail: { color: colors.muted, fontSize: 14, marginTop: 2 },
  counts: { flexDirection: 'row', borderRadius: radius.sm, backgroundColor: colors.background, paddingVertical: space.sm + 2 },
  count: { flex: 1, alignItems: 'center' },
  countDivider: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.border },
  countN: { color: colors.text, fontSize: 19, fontWeight: '800' },
  countLabel: { color: colors.muted, fontSize: 13 },
  buttons: { flexDirection: 'row', gap: space.sm },
  flex: { flex: 1 },
  bio: { color: colors.text, fontSize: 15, lineHeight: 21 },
  statHead: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  net: { color: colors.text, fontSize: 40, fontWeight: '800', fontVariant: ['tabular-nums'] },
  board: { borderRadius: radius.sm, backgroundColor: colors.background, paddingHorizontal: space.sm + 2, paddingVertical: space.xs, marginTop: space.xs },
  stat: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: space.sm },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  statLabel: { color: colors.text, fontSize: 15 },
  statValue: { color: colors.text, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
