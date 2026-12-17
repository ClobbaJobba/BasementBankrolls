import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { blockUser, reportUser } from '../../api/account';
import {
  cancelFriendRequest,
  followUser,
  getProfileResults,
  getProfileSessions,
  getProfileTotals,
  getProfileView,
  removeFollower,
  removeFriend,
  respondFriendRequest,
  sendFriendRequest,
  unfollowUser,
  type ProfileSession,
  type ProfileView,
} from '../../api/people';
import { toApiError } from '../../api/rpc';
import { formatMoney, moneyTone } from '../../lib/money';
import { formatSessionTimes } from '../../lib/time';
import { inOutText } from '../feed/inOut';
import { pickResult } from '../../lib/results';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Card, Row } from '../../ui/Card';
import { Chips } from '../../ui/Chips';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { Body, Title } from '../../ui/Title';
import { colors, space } from '../../ui/theme';
import { summarize, type StatsSummary } from '../stats/statsSummary';
import { viewLabel } from '../stats/viewLabel';
import { profileTotalsByCurrency } from './profileTotals';

/** What the buttons under a profile's header switch between. */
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
    const [totals, sessions, results] =
      view.access === 'none'
        ? [[], [], []]
        : await Promise.all([getProfileTotals(id), getProfileSessions(id), getProfileResults(id)]);
    return { view, totals: profileTotalsByCurrency(totals), sessions, stats: summarize(results) };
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
  const { view, totals, sessions, stats } = state.data;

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

  return (
    <Screen scroll>
      <Stack.Screen options={{ title: view.isMe ? 'Your profile' : `@${view.username}` }} />
      <View style={styles.head}>
        <Avatar name={view.displayName} path={view.avatarUrl} size={64} />
        <View style={styles.flex}>
          <Title>{view.displayName}</Title>
          <Body muted>{`@${view.username} · ${view.visibility === 'public' ? 'Public' : 'Private'} profile`}</Body>
        </View>
      </View>
      <View style={styles.counts}>
        <Count n={view.friendsCount} label="Friends" />
        <Count n={view.followersCount} label="Followers" />
        <Count n={view.followingCount} label="Following" />
      </View>
      {view.bio ? <Text style={styles.bio}>{view.bio}</Text> : null}
      {view.isMe ? <Button title="Edit profile" variant="secondary" onPress={() => router.push('/account')} /> : null}
      {view.isMe ? null : <ConnectionButtons view={view} busy={busy} act={act} onMore={moreActions} />}
      {view.isMe ? null : (
        <Button
          title="Compare with me"
          variant="secondary"
          onPress={() => router.push({ pathname: '/rival/[id]', params: { id: view.id } })}
        />
      )}

      {view.access === 'none' ? (
        <Body muted>This profile is private. Become friends, or follow and get approved, to see their stats and sessions.</Body>
      ) : (
        <>
          <Chips<ProfileTab> label="Show" options={PROFILE_TABS} value={tab} onChange={setTab} format={(t) => tabName[t]} fill />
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
            <>
              {sessions.length === 0 ? <Body muted>No finished sessions yet.</Body> : null}
              {sessions.map((s, i) => (
                <SessionCard key={s.sessionId ?? `${s.startedAt}:${i}`} s={s} />
              ))}
            </>
          )}
        </>
      )}
    </Screen>
  );
}

function Count({ n, label }: { n: number; label: string }) {
  return (
    <View style={styles.count}>
      <Text style={styles.countN}>{String(n)}</Text>
      <Text style={styles.countLabel}>{label}</Text>
    </View>
  );
}

function ConnectionButtons({
  view,
  busy,
  act,
  onMore,
}: {
  view: ProfileView;
  busy: boolean;
  act(a: () => Promise<unknown>): Promise<void>;
  onMore(): void;
}) {
  const friend = view.isFriend
    ? { title: 'Friends ✓', onPress: () => Alert.alert(`Unfriend ${view.displayName}?`, undefined, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Unfriend', style: 'destructive', onPress: () => void act(() => removeFriend(view.id)) },
      ]) }
    : view.friendRequest === 'received'
      ? { title: 'Accept friend request', onPress: () => void act(() => respondFriendRequest(view.id, true)) }
      : view.friendRequest === 'sent'
        ? { title: 'Friend request sent', onPress: () => void act(() => cancelFriendRequest(view.id)) }
        : { title: 'Add friend', onPress: () => void act(() => sendFriendRequest(view.id)) };
  const follow =
    view.following === 'active'
      ? { title: 'Following ✓', onPress: () => void act(() => unfollowUser(view.id)) }
      : view.following === 'pending'
        ? { title: 'Follow requested', onPress: () => void act(() => unfollowUser(view.id)) }
        : { title: view.followsMe ? 'Follow back' : 'Follow', onPress: () => void act(() => followUser(view.id)) };

  return (
    <View style={styles.buttons}>
      <View style={styles.flex}>
        <Button title={friend.title} onPress={friend.onPress} variant={view.isFriend || view.friendRequest === 'sent' ? 'secondary' : 'primary'} busy={busy} />
      </View>
      <View style={styles.flex}>
        <Button title={follow.title} onPress={follow.onPress} variant="secondary" busy={busy} />
      </View>
      <Button title="•••" variant="secondary" onPress={onMore} />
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
    <Card>
      <Text style={styles.statLabel}>{showCurrency ? `Overall up/down · ${s.currency}` : 'Overall up/down'}</Text>
      <Text style={[styles.net, netTone && { color: colors[netTone] }]}>{money(s.netCents, true)}</Text>
      {games.length > 1 ? (
        <Text style={styles.statLabel}>{games.map(([k, c]) => `${viewLabel(k)} ${money(c, true)}`).join(' · ')}</Text>
      ) : null}
      {items.map((i) => {
        const tone = i.cents === undefined || i.cents === null ? undefined : moneyTone(i.cents);
        return (
          <View key={i.label} style={styles.stat}>
            <Text style={styles.statLabel}>{i.label}</Text>
            <Text style={[styles.statValue, tone && { color: colors[tone] }]}>{i.value}</Text>
          </View>
        );
      })}
    </Card>
  );
}

/** One played session: the group (or "Personal"), their numbers, and everyone else's. */
function SessionCard({ s }: { s: ProfileSession }) {
  const money = (c: number) => formatMoney(c, s.currency, { sign: true });
  const total = pickResult(s.results, 'combined');
  const where = s.isPersonal ? 'Personal' : s.groupName;
  const detail = [
    s.name && where ? where : null,
    inOutText(s.details, s.currency),
    s.isPersonal ? null : `${s.playerCount} players`,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Card onPress={s.sessionId ? () => router.push(`/session/${s.sessionId}`) : undefined} label={s.sessionId ? 'Open session' : undefined}>
      <Row left={s.name ?? where ?? 'Game'} aside={formatSessionTimes(s.startedAt, s.endedAt)} sub={detail} right={money(total)} rightTone={moneyTone(total)} />
      {s.others.map((o) => (
        <Row
          key={o.name}
          left={`   ${o.name}`}
          sub={inOutText(o.details, s.currency) ?? undefined}
          right={money(pickResult(o.results, 'combined'))}
          rightTone={moneyTone(pickResult(o.results, 'combined'))}
        />
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  counts: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: space.md },
  count: { alignItems: 'center' },
  countN: { color: colors.text, fontSize: 20, fontWeight: '700' },
  countLabel: { color: colors.muted, fontSize: 13 },
  buttons: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  flex: { flex: 1 },
  bio: { color: colors.text, fontSize: 15, lineHeight: 21 },
  net: { color: colors.text, fontSize: 28, fontWeight: '800', fontVariant: ['tabular-nums'] },
  stat: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  statLabel: { color: colors.muted, fontSize: 15 },
  statValue: { color: colors.text, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
