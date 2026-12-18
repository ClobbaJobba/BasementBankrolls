import { router, useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useState, type ReactNode } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { playerMatches } from '../../api/guests';
import {
  followUser,
  listMyPeople,
  listSuggestedPeople,
  respondFollowRequest,
  unfollowUser,
  type MyPerson,
  type SuggestedPerson,
} from '../../api/people';
import { getRivals, type RivalRow } from '../../api/stats';
import { formatMoney } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { EmptyState } from '../../ui/EmptyState';
import { Screen } from '../../ui/Screen';
import { SegmentedTabs } from '../../ui/SegmentedTabs';
import { SkeletonBlock } from '../../ui/Skeleton';
import { colors, radius, space } from '../../ui/theme';
import { Body } from '../../ui/Title';

export const PLAYER_TABS = ['friends', 'following', 'followers'] as const;
export type PlayersTab = (typeof PLAYER_TABS)[number];
const tabName: Record<PlayersTab, string> = { friends: 'Friends', following: 'Following', followers: 'Followers' };

/** Friends follow each other. */
export const isFriend = (p: MyPerson) => p.iFollow === 'active' && p.followsMe === 'active';

/**
 * Splits everyone into the three tabs. Friends: you follow each other. Following: everyone you
 * follow or asked to follow (friends included). Followers: people waiting for your approval,
 * then everyone who follows you. Search matches names and @usernames.
 */
export function playerTabs(people: MyPerson[], query: string) {
  const shown = people.filter((p) => playerMatches(p, query));
  return {
    friends: shown.filter(isFriend),
    following: shown.filter((p) => p.iFollow !== null),
    requests: shown.filter((p) => p.followsMe === 'pending'),
    followers: shown.filter((p) => p.followsMe === 'active'),
  };
}

/** Your record with someone over all time: "14 games together · you're +$64.00". */
export function recordLine(rows: RivalRow[] | undefined): string | null {
  if (!rows || rows.length === 0) return null;
  const games = rows.reduce((n, r) => n + r.sessions, 0);
  const head = `${games} ${games === 1 ? 'game' : 'games'} together`;
  // One currency: your net against them. Several: the count alone.
  return rows.length === 1 ? `${head} · you're ${formatMoney(rows[0].my_net_cents, rows[0].currency, { sign: true })}` : head;
}

/** The button on a row, from how you two are connected. */
export function rowButton(p: Pick<MyPerson, 'iFollow' | 'followsMe'>): { title: string; primary: boolean } {
  if (p.iFollow === 'active' && p.followsMe === 'active') return { title: 'Friends', primary: false };
  if (p.iFollow === 'active') return { title: 'Following', primary: false };
  if (p.iFollow === 'pending') return { title: 'Requested', primary: false };
  return { title: p.followsMe === 'active' ? 'Follow back' : 'Follow', primary: true };
}

/**
 * The Players tab: the social side. Guests aren't here (they belong to groups). Friends are
 * people who follow each other. Tabs: Friends (with your record together), Following (and
 * people from your groups you could follow) and Followers (follow requests pinned at the top).
 * The search box filters the open tab; the gold + finds new people by username.
 */
export function PlayersScreen() {
  const people = useAsync(listMyPeople, []);
  const suggested = useAsync(() => listSuggestedPeople(), []);
  const rivals = useAsync(() => getRivals(), []);
  const [tab, setTab] = useState<PlayersTab>('friends');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      void people.reload();
      void suggested.reload();
      void rivals.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const byPerson = new Map<string, RivalRow[]>();
  for (const r of rivals.data ?? []) byPerson.set(r.user_id, [...(byPerson.get(r.user_id) ?? []), r]);
  const all = people.data ?? [];
  const tabs = playerTabs(all, query);
  const counts = { friends: all.filter(isFriend).length, following: all.filter((p) => p.iFollow !== null).length, followers: all.filter((p) => p.followsMe === 'active').length };

  async function act(id: string, work: () => Promise<unknown>) {
    setBusy(id);
    try {
      await work();
      await Promise.all([people.reload(), suggested.reload()]);
    } catch {
      Alert.alert('Something went wrong', 'Check your connection and try again.');
    } finally {
      setBusy(null);
    }
  }

  function press(p: MyPerson) {
    if (p.iFollow === null) {
      void act(p.id, () => followUser(p.id));
      return;
    }
    const friend = isFriend(p);
    Alert.alert(p.iFollow === 'pending' ? `Withdraw your request to ${p.displayName}?` : `Unfollow ${p.displayName}?`, friend ? "You won't be friends any more." : undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: p.iFollow === 'pending' ? 'Withdraw' : 'Unfollow', style: 'destructive', onPress: () => void act(p.id, () => unfollowUser(p.id)) },
    ]);
  }

  const header = (
    <>
      <View style={styles.search}>
        <SymbolView name="magnifyingglass" size={18} tintColor={colors.accent} fallback={<Text style={styles.glyph}>⌕</Text>} />
        <TextInput
          accessibilityLabel="Search people"
          placeholder="Search people"
          placeholderTextColor={colors.muted}
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          style={styles.input}
        />
      </View>
      <SegmentedTabs<PlayersTab> label="People" tabs={PLAYER_TABS} value={tab} onChange={setTab} format={(t) => `${tabName[t]} ${counts[t]}`} />
    </>
  );

  const row = (p: MyPerson) => {
    const b = rowButton(p);
    return (
      <PersonLine
        key={p.id}
        person={p}
        line={recordLine(byPerson.get(p.id)) ?? 'No games together yet'}
        right={<Pill title={b.title} primary={b.primary} busy={busy === p.id} onPress={() => press(p)} label={`${b.title}, ${p.displayName}`} />}
      />
    );
  };
  const loading = !people.data && !people.error;
  const list = tab === 'friends' ? tabs.friends : tab === 'following' ? tabs.following : tabs.followers;
  const searching = query.trim().length > 0;

  return (
    <Screen scroll header={header}>
      {loading ? <SkeletonRows /> : null}
      {people.error ? <Body muted>Couldn’t load your people. Switch tabs and come back to try again.</Body> : null}

      {tab === 'followers' && tabs.requests.length > 0 ? (
        <View style={[styles.card, styles.requests]}>
          <View style={styles.sectionHead}>
            <Text style={[styles.section, styles.gold]}>{`Follow requests · ${tabs.requests.length}`}</Text>
            <Text style={styles.muted}>Your profile is private</Text>
          </View>
          {tabs.requests.map((p) => (
            <PersonLine
              key={p.id}
              person={p}
              line={recordLine(byPerson.get(p.id)) ?? 'No games with you yet'}
              right={
                <View style={styles.pair}>
                  <Pill title="Accept" primary busy={busy === p.id} onPress={() => void act(p.id, () => respondFollowRequest(p.id, true))} label={`Accept ${p.displayName}`} />
                  <Pill title="✕" busy={false} onPress={() => void act(p.id, () => respondFollowRequest(p.id, false))} label={`Decline ${p.displayName}`} />
                </View>
              }
            />
          ))}
        </View>
      ) : null}

      {people.data && list.length > 0 ? <View style={styles.card}>{list.map(row)}</View> : null}

      {people.data && list.length === 0 && (tab !== 'followers' || tabs.requests.length === 0) ? (
        searching ? (
          <Body muted>Nobody here matches. Tap + to find someone by username.</Body>
        ) : (
          <EmptyState
            emoji={tab === 'friends' ? '🤝' : tab === 'following' ? '👀' : '📣'}
            title={tab === 'friends' ? 'No friends yet' : tab === 'following' ? 'You’re not following anyone' : 'No followers yet'}
            text={
              tab === 'friends'
                ? 'Friends are people you follow who follow you back. They see your numbers, and you see theirs.'
                : tab === 'following'
                  ? 'Follow the people you play with to see their games in your feed.'
                  : 'When someone follows you, they show up here.'
            }
            action={{ title: 'Find people', onPress: () => router.push('/find-people') }}
          />
        )
      ) : null}

      {tab === 'following' && !searching && (suggested.data ?? []).length > 0 ? (
        <>
          <Text style={styles.section}>From your groups</Text>
          <View style={styles.card}>
            {(suggested.data ?? []).map((p: SuggestedPerson) => (
              <PersonLine
                key={p.id}
                person={p}
                line={`${p.groupName} · ${p.sessionsTogether} ${p.sessionsTogether === 1 ? 'game' : 'games'} with you`}
                right={<Pill title="Follow" primary busy={busy === p.id} onPress={() => void act(p.id, () => followUser(p.id))} label={`Follow ${p.displayName}`} />}
              />
            ))}
          </View>
        </>
      ) : null}
    </Screen>
  );
}

function PersonLine({ person, line, right }: { person: { id: string; displayName: string; username: string; avatarPath?: string | null }; line: string; right: ReactNode }) {
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${person.displayName}`}
        onPress={() => router.push(`/user/${person.id}`)}
        style={({ pressed }) => [styles.who, pressed && styles.pressed]}
      >
        <Avatar name={person.displayName} path={person.avatarPath} size={42} />
        <View style={styles.names}>
          <Text style={styles.name} numberOfLines={1}>
            {person.displayName}
          </Text>
          <Text style={styles.sub} numberOfLines={1}>{`@${person.username}`}</Text>
          <Text style={styles.line} numberOfLines={2}>
            {line}
          </Text>
        </View>
      </Pressable>
      {right}
    </View>
  );
}

/** A small rounded button for a row: gold for the thing to do, outlined otherwise. */
function Pill({ title, primary, busy, onPress, label }: { title: string; primary?: boolean; busy: boolean; onPress(): void; label: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy }}
      onPress={busy ? undefined : onPress}
      style={({ pressed }) => [styles.pill, primary ? styles.pillPrimary : styles.pillOutline, (pressed || busy) && styles.pressed]}
    >
      <Text style={[styles.pillText, primary && styles.pillTextPrimary]}>{title}</Text>
    </Pressable>
  );
}

function SkeletonRows() {
  return (
    <View style={styles.card} accessible accessibilityLabel="Loading">
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={styles.row}>
          <SkeletonBlock width={42} height={42} round />
          <View style={styles.names}>
            <SkeletonBlock width="50%" height={14} />
            <SkeletonBlock width="70%" height={12} />
          </View>
          <SkeletonBlock width={72} height={28} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  glyph: { color: colors.accent, fontSize: 20 },
  input: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: space.sm + 4 },
  card: {
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  requests: { borderColor: '#5A4A1E', paddingVertical: space.sm },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingTop: space.xs },
  section: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  gold: { color: colors.accent },
  muted: { color: colors.muted, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm + 2 },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
  pressed: { opacity: 0.6 },
  names: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  sub: { color: colors.muted, fontSize: 13 },
  line: { color: colors.text, fontSize: 13 },
  pair: { flexDirection: 'row', gap: space.xs + 2 },
  pill: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: radius.sm + 2, borderWidth: 1 },
  pillPrimary: { backgroundColor: colors.accent, borderColor: colors.accent },
  pillOutline: { borderColor: colors.border },
  pillText: { color: colors.text, fontSize: 14, fontWeight: '800' },
  pillTextPrimary: { color: colors.background },
});
