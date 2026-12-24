import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { listBlockedIds } from '../../api/account';
import { listGuestClaims } from '../../api/claims';
import { getGroup, liftGroupBan, listGroupBans, listGroupMembers, type GroupBan } from '../../api/groups';
import { listMyGuests, type Guest } from '../../api/guests';
import { getGroupLeaderboard, type LeaderboardDbRow } from '../../api/stats';
import type { GroupMember } from '../../api/types';
import { useAuth } from '../../lib/auth';
import { formatMoney } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { EmptyState } from '../../ui/EmptyState';
import { HeaderAddButton } from '../../ui/HeaderAddButton';
import { openProfile } from '../../ui/ProfileLink';
import { Screen } from '../../ui/Screen';
import { SegmentedTabs } from '../../ui/SegmentedTabs';
import { SkeletonBlock } from '../../ui/Skeleton';
import { ErrorView } from '../../ui/StateViews';
import { colors, radius, space } from '../../ui/theme';
import { promptGuestName } from '../people/addGuestFlow';
import { GuestClaims } from './GuestClaims';
import { canRemoveMember, memberActions } from './memberActions';

export const MEMBER_TABS = ['members', 'guests'] as const;
export type MemberTab = (typeof MEMBER_TABS)[number];

const roleBadge = { owner: 'Owner', admin: 'Admin', member: null } as const;

/** Each member's all-time sessions and net in the group, from the leaderboard rows (summed over game types). */
/** Each member's sessions and net. The net is null when the group keeps it from you. */
export function memberRecords(rows: LeaderboardDbRow[]): Map<string, { sessions: number; netCents: number | null }> {
  const byUser = new Map<string, { sessions: number; netCents: number | null }>();
  for (const r of rows) {
    if (!r.user_id) continue;
    const cur = byUser.get(r.user_id) ?? { sessions: 0, netCents: 0 };
    byUser.set(r.user_id, { sessions: cur.sessions + r.sessions_played, netCents: cur.netCents === null || r.result_cents === null ? null : cur.netCents + r.result_cents });
  }
  return byUser;
}

const sessionsText = (n: number) => (n === 0 ? 'No sessions yet' : `${n} ${n === 1 ? 'session' : 'sessions'}`);
const tone = (cents: number) => (cents > 0 ? styles.win : cents < 0 ? styles.loss : null);

/**
 * Members (route /group/<id>/members): Members and Guests tabs with counts. Members are the
 * people with accounts (owner, then admins, then everyone else) with their role badge and
 * all-time net in the group; tap one for their profile, compare, block or report, and owners and admins can
 * remove people (anyone they stopped from rejoining is listed underneath). Guests
 * are the group's players without an account, with their record; tap one for their page.
 * Anyone in the group can add a guest (the gold + or the button on the Guests tab).
 */
export function GroupMembersScreen() {
  const { id, tab: openTab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const { profile } = useAuth();
  const [tab, setTab] = useState<MemberTab>(openTab === 'guests' ? 'guests' : 'members');
  const state = useAsync(async () => {
    const [group, members, blocked, guests, board] = await Promise.all([
      getGroup(id),
      listGroupMembers(id),
      listBlockedIds(),
      listMyGuests(),
      getGroupLeaderboard(id, { from: null, to: null }),
    ]);
    const role = members.find((m) => m.userId === profile?.id)?.role;
    const manages = role === 'owner' || role === 'admin';
    // Best effort: the member list still shows if this can't load.
    const bans = manages ? await listGroupBans(id).catch(() => []) : [];
    const claims = manages ? await listGuestClaims(id).catch(() => []) : [];
    return { group, members, role, bans, claims, blocked, guests: guests.filter((g) => g.groupId === id), records: memberRecords(board) };
  }, [id, profile?.id]);

  useFocusEffect(
    useCallback(() => {
      void state.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const groupName = state.data?.group.name ?? 'this group';
  async function addGuest() {
    const guestId = await promptGuestName(id, groupName);
    if (!guestId) return;
    setTab('guests');
    await state.reload();
  }

  function allowBack(b: GroupBan) {
    Alert.alert(`Let ${b.displayName} ask to join again?`, 'The invite code will work for them. An owner or admin still approves them.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Allow',
        onPress: () =>
          void liftGroupBan(id, b.userId).then(state.reload, () => Alert.alert('Something went wrong', 'Check your connection and try again.')),
      },
    ]);
  }

  const counts = { members: state.data?.members.length, guests: state.data?.guests.length };
  const header = (
    <SegmentedTabs<MemberTab>
      label="Members and guests"
      tabs={MEMBER_TABS}
      value={tab}
      onChange={setTab}
      format={(t) => `${t === 'members' ? 'Members' : 'Guests'}${counts[t] === undefined ? '' : ` ${counts[t]}`}`}
    />
  );
  const stackHeader = (
    <Stack.Screen
      options={{ title: 'Members', headerRight: () => <HeaderAddButton label="Add a guest" onPress={() => void addGuest()} /> }}
    />
  );

  if (state.loading && !state.data) {
    return (
      <Screen scroll header={header}>
        {stackHeader}
        <SkeletonRows />
      </Screen>
    );
  }
  if (!state.data) return <ErrorView onRetry={state.reload} />;
  const { group, members, role, bans, claims, blocked, guests, records } = state.data;

  return (
    <Screen scroll header={header}>
      {stackHeader}
      {tab === 'members' ? (
        <>
          <View style={styles.card}>
            {members.map((m, i) => (
              <MemberRow
                key={m.userId}
                member={m}
                first={i === 0}
                me={m.userId === profile?.id}
                blocked={blocked.includes(m.userId)}
                record={records.get(m.userId)}
                currency={group.currency}
                onPress={() => (m.userId === profile?.id ? openProfile(m.userId) : memberActions(m, blocked.includes(m.userId), state.reload, group, canRemoveMember(role, m.role), records.get(m.userId)?.netCents !== null))}
              />
            ))}
          </View>
          {bans.length > 0 ? (
            <>
              <Text style={styles.section}>{`Can't rejoin · ${bans.length}`}</Text>
              <View style={styles.card}>
                {bans.map((b, i) => (
                  <View key={b.userId} style={[styles.row, i > 0 && styles.divider]}>
                    <Avatar name={b.displayName} path={b.avatarUrl} size={40} />
                    <View style={styles.flex}>
                      <Text style={styles.name} numberOfLines={1}>
                        {b.displayName}
                      </Text>
                      <Text style={styles.sub}>{`@${b.username}`}</Text>
                    </View>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Let ${b.displayName} rejoin`} onPress={() => allowBack(b)} hitSlop={8}>
                      <Text style={styles.addLink}>Allow</Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            </>
          ) : null}
        </>
      ) : guests.length === 0 ? (
        <EmptyState
          emoji="🪑"
          title="No guests yet"
          text="Guests are people at your table without an account. Add them once and their results follow them from game to game. If they join later, an owner or admin can merge them into their account."
          action={{ title: 'Add a guest', onPress: () => void addGuest() }}
        />
      ) : (
        <>
          <GuestClaims claims={claims} onChange={state.reload} />
          <View style={styles.sectionLine}>
            <Text style={styles.section}>{`Guests · ${guests.length}`}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Add a guest" onPress={() => void addGuest()} hitSlop={8}>
              <Text style={styles.addLink}>+ Add a guest</Text>
            </Pressable>
          </View>
          <View style={styles.card}>
            {guests.map((g, i) => (
              <GuestRow key={g.id} guest={g} first={i === 0} />
            ))}
          </View>
        </>
      )}
    </Screen>
  );
}

function MemberRow({
  member: m,
  first,
  me,
  blocked,
  record,
  currency,
  onPress,
}: {
  member: GroupMember;
  first: boolean;
  me: boolean;
  blocked: boolean;
  record?: { sessions: number; netCents: number | null };
  currency: string;
  onPress(): void;
}) {
  const badge = roleBadge[m.role];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={me ? 'Your profile' : `Options for ${m.displayName}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, !first && styles.divider, pressed && styles.pressed]}
    >
      <Avatar name={m.displayName} path={m.avatarUrl} size={40} />
      <View style={styles.flex}>
        <View style={styles.nameLine}>
          <Text style={styles.name} numberOfLines={1}>
            {m.displayName}
          </Text>
          {badge ? <Badge title={badge} tone={m.role === 'owner' ? 'gold' : 'muted'} /> : null}
          {blocked ? <Badge title="Blocked" tone="muted" /> : null}
        </View>
        <Text style={styles.sub}>{me ? `@${m.username} · you` : `@${m.username}`}</Text>
      </View>
      <View style={styles.right}>
        {record && record.sessions > 0 && record.netCents !== null ? (
          <Text style={[styles.net, tone(record.netCents)]}>{formatMoney(record.netCents, currency, { sign: true })}</Text>
        ) : null}
        <Text style={styles.small}>{sessionsText(record?.sessions ?? 0)}</Text>
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

function GuestRow({ guest: g, first }: { guest: Guest; first: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${g.displayName}`}
      onPress={() => router.push(`/guest/${g.id}`)}
      style={({ pressed }) => [styles.row, !first && styles.divider, pressed && styles.pressed]}
    >
      <Avatar name={g.displayName} size={40} />
      <View style={styles.flex}>
        <View style={styles.nameLine}>
          <Text style={styles.name} numberOfLines={1}>
            {g.displayName}
          </Text>
          <Badge title="Guest" tone="muted" />
        </View>
        <Text style={styles.sub}>No account</Text>
      </View>
      <View style={styles.right}>
        {g.sessionsPlayed > 0 && g.resultCents !== null ? (
          <Text style={[styles.net, tone(g.resultCents)]}>{formatMoney(g.resultCents, g.currency, { sign: true })}</Text>
        ) : null}
        <Text style={styles.small}>{sessionsText(g.sessionsPlayed)}</Text>
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

function SkeletonRows() {
  return (
    <View style={styles.card} accessible accessibilityLabel="Loading">
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={[styles.row, i > 0 && styles.divider]}>
          <SkeletonBlock width={40} height={40} round />
          <View style={[styles.flex, styles.skeletonLines]}>
            <SkeletonBlock width="50%" height={14} />
            <SkeletonBlock width="35%" height={12} />
          </View>
          <SkeletonBlock width={64} height={14} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space.md - 2,
    paddingVertical: space.xs,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 4, paddingVertical: space.sm + 2 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  pressed: { opacity: 0.7 },
  flex: { flex: 1, minWidth: 0 },
  skeletonLines: { gap: 6 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  name: { color: colors.text, fontSize: 16, fontWeight: '600', flexShrink: 1 },
  sub: { color: colors.muted, fontSize: 13.5, marginTop: 2 },
  right: { alignItems: 'flex-end' },
  net: { color: colors.text, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  small: { color: colors.muted, fontSize: 12 },
  win: { color: colors.win },
  loss: { color: colors.loss },
  chevron: { color: colors.muted, fontSize: 20 },
  sectionLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  section: { color: colors.muted, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8 },
  addLink: { color: colors.accent, fontSize: 14, fontWeight: '700' },
});
