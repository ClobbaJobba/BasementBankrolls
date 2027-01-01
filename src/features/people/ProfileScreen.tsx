import * as Clipboard from 'expo-clipboard';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { blockUser, reportUser } from '../../api/account';
import { getPaymentAccounts } from '../../api/paymentAccounts';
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
import { showZelle } from '../../lib/zelle';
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
import { AllStatsCard } from '../stats/AllStatsCard';
import { summarize } from '../stats/statsSummary';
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
    // Only two lines on the card, so the page works without them.
    const [view, accounts] = await Promise.all([getProfileView(id), getPaymentAccounts(id).catch(() => null)]);
    const [totals, results] =
      view.access === 'none' ? [[], []] : await Promise.all([getProfileTotals(id), getProfileResults(id)]);
    return { view, accounts, totals: profileTotalsByCurrency(totals), stats: summarize(results) };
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
  const { view, accounts, totals, stats } = state.data;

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
        {/* Only for people allowed to see them. Tapping one copies it; it's never a link (see PaySheet). */}
        {accounts?.venmo ? <PayAccount label="Venmo" value={`@${accounts.venmo}`} copy={accounts.venmo} /> : null}
        {accounts?.zelle ? <PayAccount label="Zelle" value={showZelle(accounts.zelle)} copy={accounts.zelle} /> : null}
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
                <AllStatsCard
                  key={st.currency}
                  s={st}
                  byGame={totals.find((t) => t.currency === st.currency)?.byGame ?? {}}
                  showCurrency={stats.length > 1}
                />
              ))}
            </>
          ) : (
            // The same rows as You > Sessions, with their results; each opens its post.
            <FeedList view="people" userId={view.id} months emptyText="No finished sessions yet." />
          )}
        </>
      )}
    </Screen>
  );
}

/** Someone's Venmo or Zelle. Tapping it copies `copy`, which pastes into the other app as it is. */
function PayAccount({ label, value, copy }: { label: string; value: string; copy: string }) {
  const [copied, setCopied] = useState(0);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(0), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Copy ${label}, ${value}`}
      onPress={() =>
        void Clipboard.setStringAsync(copy).then(
          () => setCopied((n) => n + 1),
          () => Alert.alert("Couldn't copy that", 'Try again.'),
        )
      }
      hitSlop={6}
      style={({ pressed }) => [styles.account, pressed && styles.pressed]}
    >
      <Text style={styles.accountLabel}>{label}</Text>
      <Text style={[styles.accountValue, styles.flex]}>{value}</Text>
      <Text accessibilityLiveRegion="polite" style={styles.copy}>
        {copied ? 'Copied' : 'Copy'}
      </Text>
    </Pressable>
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
  account: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 32 },
  copy: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  pressed: { opacity: 0.6 },
  accountLabel: { color: colors.muted, fontSize: 15, minWidth: 48 },
  accountValue: { color: colors.text, fontSize: 15, fontWeight: '600', flex: 1 },
  bio: { color: colors.text, fontSize: 15, lineHeight: 21 },
});
