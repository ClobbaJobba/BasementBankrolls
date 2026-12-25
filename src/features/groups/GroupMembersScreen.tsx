import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { listBlockedIds } from '../../api/account';
import { listGuestClaims } from '../../api/claims';
import { getGroup, liftGroupBan, listGroupBans, listGroupMembers, type GroupBan } from '../../api/groups';
import { listMyGuests } from '../../api/guests';
import { getGroupLeaderboard, type LeaderboardDbRow } from '../../api/stats';
import { useAuth } from '../../lib/auth';
import { formatMoney } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { Badge } from '../../ui/Badge';
import { EmptyState } from '../../ui/EmptyState';
import { HeaderAddButton } from '../../ui/HeaderAddButton';
import { IconButton } from '../../ui/IconButton';
import { PersonCard, PersonRow, PersonRowsSkeleton } from '../../ui/PersonRow';
import { Pill } from '../../ui/Pill';
import { Screen } from '../../ui/Screen';
import { SegmentedTabs } from '../../ui/SegmentedTabs';
import { ErrorView } from '../../ui/StateViews';
import { colors } from '../../ui/theme';
import { promptGuestName } from '../people/addGuestFlow';
import { GuestClaims } from './GuestClaims';
import { canRemoveMember, memberActions } from './memberActions';

export const MEMBER_TABS = ['members', 'guests'] as const;
export type MemberTab = (typeof MEMBER_TABS)[number];

const roleBadge = { owner: 'Owner', admin: 'Admin', member: null } as const;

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
 * all-time net in the group; tap one for their profile. Their ••• has their sessions here, compare, block and
 * report, and owners and admins can remove people (anyone they stopped from rejoining is listed underneath). Guests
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
        <PersonRowsSkeleton />
      </Screen>
    );
  }
  if (!state.data) return <ErrorView onRetry={state.reload} />;
  const { group, members, role: myRole, bans, claims, blocked, guests, records } = state.data;

  return (
    <Screen scroll header={header}>
      {stackHeader}
      {tab === 'members' ? (
        <>
          <PersonCard>
            {members.map((m, i) => {
              const me = m.userId === profile?.id;
              const isBlocked = blocked.includes(m.userId);
              const record = records.get(m.userId);
              const role = roleBadge[m.role];
              return (
                <PersonRow
                  key={m.userId}
                  userId={m.userId}
                  name={m.displayName}
                  avatarPath={m.avatarUrl}
                  label={me ? 'Your profile' : undefined}
                  badges={
                    <>
                      {role ? <Badge title={role} tone={m.role === 'owner' ? 'gold' : 'muted'} /> : null}
                      {isBlocked ? <Badge title="Blocked" tone="muted" /> : null}
                    </>
                  }
                  sub={me ? `@${m.username} · you` : `@${m.username}`}
                  first={i === 0}
                  right={
                    <>
                      <Record sessions={record?.sessions ?? 0} netCents={record?.netCents ?? null} currency={group.currency} />
                      {me ? (
                        <View style={styles.noMenu} />
                      ) : (
                        <IconButton
                          symbol="ellipsis"
                          fallback="•••"
                          label={`Options for ${m.displayName}`}
                          onPress={() => memberActions(m, isBlocked, state.reload, group, canRemoveMember(myRole, m.role), record?.netCents !== null)}
                          size={MENU}
                          tint={colors.muted}
                        />
                      )}
                    </>
                  }
                />
              );
            })}
          </PersonCard>
          {bans.length > 0 ? (
            <>
              <Text style={styles.section}>{`Can't rejoin · ${bans.length}`}</Text>
              <PersonCard>
                {bans.map((b, i) => (
                  <PersonRow
                    key={b.userId}
                    userId={b.userId}
                    name={b.displayName}
                    avatarPath={b.avatarUrl}
                    sub={`@${b.username}`}
                    first={i === 0}
                    right={<Pill title="Allow" label={`Let ${b.displayName} rejoin`} onPress={() => allowBack(b)} />}
                  />
                ))}
              </PersonCard>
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
          <PersonCard>
            {guests.map((g, i) => (
              <PersonRow
                key={g.id}
                name={g.displayName}
                badges={<Badge title="Guest" tone="muted" />}
                sub="No account"
                first={i === 0}
                onPress={() => router.push(`/guest/${g.id}`)}
                right={<Record sessions={g.sessionsPlayed} netCents={g.resultCents} currency={g.currency} />}
              />
            ))}
          </PersonCard>
        </>
      )}
    </Screen>
  );
}

/** Someone's net in the group and how many sessions they've played there. */
function Record({ sessions, netCents, currency }: { sessions: number; netCents: number | null; currency: string }) {
  return (
    <View style={styles.right}>
      {sessions > 0 && netCents !== null ? <Text style={[styles.net, tone(netCents)]}>{formatMoney(netCents, currency, { sign: true })}</Text> : null}
      <Text style={styles.small}>{sessionsText(sessions)}</Text>
    </View>
  );
}

/** How wide the ••• is, so your own row (without one) lines up with the rest. */
const MENU = 20;

const styles = StyleSheet.create({
  noMenu: { width: MENU },
  right: { alignItems: 'flex-end' },
  net: { color: colors.text, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  small: { color: colors.muted, fontSize: 12 },
  win: { color: colors.win },
  loss: { color: colors.loss },
  sectionLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  section: { color: colors.muted, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8 },
  addLink: { color: colors.accent, fontSize: 14, fontWeight: '700' },
});
