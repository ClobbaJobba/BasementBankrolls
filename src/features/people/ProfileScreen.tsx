import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { blockUser, reportUser } from '../../api/account';
import {
  cancelFriendRequest,
  followUser,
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
import { Card, Row, SectionTitle } from '../../ui/Card';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { Body, Title } from '../../ui/Title';
import { colors, space } from '../../ui/theme';
import { viewLabel } from '../stats/viewLabel';
import { profileTotalsByCurrency } from './profileTotals';

/** Someone's profile (or yours): connection buttons, then whatever you're allowed to see. */
export function ProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useAsync(async () => {
    const view = await getProfileView(id);
    const [totals, sessions] =
      view.access === 'none' ? [[], []] : await Promise.all([getProfileTotals(id), getProfileSessions(id)]);
    return { view, totals: profileTotalsByCurrency(totals), sessions };
  }, [id]);
  const [busy, setBusy] = useState(false);

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) {
    return (
      <ErrorView
        message={toApiError(state.error).code === 'invalid_user' ? "This profile isn't available." : undefined}
        onRetry={state.reload}
      />
    );
  }
  const { view, totals, sessions } = state.data;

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
      {view.isMe ? null : <ConnectionButtons view={view} busy={busy} act={act} onMore={moreActions} />}
      {view.isMe ? null : (
        <Button
          title="Compare with me"
          variant="secondary"
          onPress={() => router.push({ pathname: '/rival/[id]', params: { id: view.id } })}
        />
      )}

      {view.access === 'none' ? (
        <Body muted>This profile is private. Become friends, or follow and get approved, to see their results.</Body>
      ) : (
        <>
          <SectionTitle>Overall up/down</SectionTitle>
          {totals.length === 0 ? <Body muted>No finished sessions yet.</Body> : null}
          {totals.map((t) => (
            <Card key={t.currency}>
              <Row
                left={formatMoney(pickResult(t.byGame, 'combined'), t.currency, { sign: true })}
                leftTone={moneyTone(pickResult(t.byGame, 'combined'))}
                sub={Object.entries(t.byGame)
                  .map(([k, c]) => `${viewLabel(k)} ${formatMoney(c, t.currency, { sign: true })}`)
                  .join(' · ')}
                right={t.currency}
              />
            </Card>
          ))}
          <SectionTitle>Sessions</SectionTitle>
          {sessions.map((s, i) => (
            <SessionCard key={s.sessionId ?? `${s.startedAt}:${i}`} s={s} />
          ))}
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
});
