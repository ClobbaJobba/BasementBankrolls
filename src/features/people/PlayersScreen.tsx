import { router, useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useState } from 'react';
import { ActionSheetIOS, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { listMyGroups } from '../../api/groups';
import { listMyGuests, playerMatches, type Guest } from '../../api/guests';
import { listFriends, type PersonSummary } from '../../api/people';
import { useAuth } from '../../lib/auth';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { IconButton } from '../../ui/IconButton';
import { Screen } from '../../ui/Screen';
import { colors, radius, space } from '../../ui/theme';
import { Body } from '../../ui/Title';
import { addGuestToOneOfMyGroups } from './addGuestFlow';

export type PlayersFilter = 'all' | 'friends' | 'guests';
const FILTERS: { key: PlayersFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'friends', label: 'Friends' },
  { key: 'guests', label: 'Guests' },
];

/** One line on the Players tab: you, a friend, or a guest. */
export type PlayerEntry =
  | { kind: 'me'; key: string; id: string; displayName: string; username: string; avatarPath: string | null }
  | { kind: 'friend'; key: string; person: PersonSummary; displayName: string; username: string }
  | { kind: 'guest'; key: string; guest: Guest; displayName: string };

/**
 * The rows for a filter and search: All is you first, then friends and guests by name;
 * Friends and Guests are just those. Search matches names and @usernames.
 */
export function playerEntries(
  me: { id: string; display_name: string; username: string; avatar_url: string | null } | null,
  friends: PersonSummary[],
  guests: Guest[],
  filter: PlayersFilter,
  query: string,
): PlayerEntry[] {
  const friendRows: PlayerEntry[] = friends.map((p) => ({ kind: 'friend', key: `f:${p.id}`, person: p, displayName: p.displayName, username: p.username }));
  const guestRows: PlayerEntry[] = guests.map((g) => ({ kind: 'guest', key: `g:${g.id}`, guest: g, displayName: g.displayName }));
  const byName = (a: PlayerEntry, b: PlayerEntry) => a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' });
  const rows =
    filter === 'friends' ? friendRows : filter === 'guests' ? guestRows : [...friendRows, ...guestRows];
  rows.sort(byName);
  const meRow: PlayerEntry[] =
    me && filter === 'all'
      ? [{ kind: 'me', key: 'me', id: me.id, displayName: me.display_name, username: me.username, avatarPath: me.avatar_url }]
      : [];
  return [...meRow, ...rows].filter((r) => playerMatches({ displayName: r.displayName, username: 'username' in r ? r.username : undefined }, query));
}

/**
 * The Players tab: everyone you play with. All, Friends (people with accounts you're friends
 * with) and Guests (players without an account, tracked in one of your groups). The search box
 * filters the list, and + adds a friend or a guest.
 */
export function PlayersScreen() {
  const { profile } = useAuth();
  const friends = useAsync(listFriends, []);
  const guests = useAsync(listMyGuests, []);
  const groups = useAsync(listMyGroups, []);
  const [filter, setFilter] = useState<PlayersFilter>('all');
  const [query, setQuery] = useState('');

  useFocusEffect(
    useCallback(() => {
      void friends.reload();
      void guests.reload();
      void groups.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  async function newGuest() {
    const id = await addGuestToOneOfMyGroups((groups.data ?? []).map((g) => ({ id: g.id, name: g.name })), query.trim());
    if (!id) return;
    setQuery('');
    setFilter('guests');
    await guests.reload();
  }

  function add() {
    const options = ['Add a friend', 'Add a guest', 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Add a player', message: 'Friends have an account. A guest is someone at the table without one.', options, cancelButtonIndex: 2 },
      (i) => {
        if (i === 0) router.push('/find-people');
        else if (i === 1) void newGuest();
      },
    );
  }

  const rows = playerEntries(profile ?? null, friends.data ?? [], guests.data ?? [], filter, query);
  const loaded = !!friends.data && !!guests.data;
  const total = (friends.data?.length ?? 0) + (guests.data?.length ?? 0) + (profile ? 1 : 0);

  function open(row: PlayerEntry) {
    if (row.kind === 'me') router.push('/account');
    else if (row.kind === 'friend') router.push(`/user/${row.person.id}`);
    else router.push(`/guest/${row.guest.id}`);
  }

  return (
    <Screen scroll>
      <View style={styles.titleRow}>
        <Text style={styles.title} accessibilityRole="header">
          Players
        </Text>
        {loaded ? <Text style={styles.count} accessibilityLabel={`${total} players`}>{total}</Text> : null}
      </View>

      <View style={styles.search}>
        <SymbolView
          name="magnifyingglass"
          size={20}
          tintColor={colors.accent}
          fallback={<Text style={styles.searchIcon}>⌕</Text>}
        />
        <TextInput
          accessibilityLabel="Search players"
          placeholder="Search or add a player"
          placeholderTextColor={colors.muted}
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          style={styles.searchInput}
        />
        <IconButton symbol="plus" fallback="+" label="Add a player" onPress={add} tint={colors.accent} size={22} />
      </View>

      <View style={styles.filters} accessibilityRole="tablist">
        {FILTERS.map((f) => {
          const selected = f.key === filter;
          return (
            <Pressable
              key={f.key}
              accessibilityRole="tab"
              accessibilityLabel={f.label}
              accessibilityState={{ selected }}
              onPress={() => setFilter(f.key)}
              style={[styles.filter, selected && styles.filterOn]}
            >
              <Text style={[styles.filterText, selected && styles.filterTextOn]}>{f.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.list}>
        {rows.map((row) => (
          <Pressable
            key={row.key}
            accessibilityRole="button"
            accessibilityLabel={row.kind === 'me' ? 'Your account' : `Open ${row.displayName}`}
            onPress={() => open(row)}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <Avatar
              name={row.displayName}
              path={row.kind === 'me' ? row.avatarPath : row.kind === 'friend' ? row.person.avatarPath : null}
              size={44}
            />
            <View style={styles.names}>
              <View style={styles.nameLine}>
                <Text style={styles.name} numberOfLines={1}>
                  {row.displayName}
                </Text>
                {row.kind === 'me' ? <Text style={styles.tag}>You</Text> : null}
              </View>
              {row.kind === 'guest' ? (
                <Text style={styles.sub} numberOfLines={1}>{`Guest · ${row.guest.groupName}`}</Text>
              ) : (
                <Text style={styles.sub} numberOfLines={1}>{`@${row.username}`}</Text>
              )}
            </View>
            <Text style={styles.chevron}>›</Text>
          </Pressable>
        ))}
      </View>
      {loaded && rows.length === 0 ? (
        <Body muted>
          {query.trim()
            ? 'Nobody matches. Tap + to add them as a friend or a guest.'
            : filter === 'guests'
              ? 'No guests yet. Tap + to add someone at the table who has no account.'
              : 'No friends yet. Tap + to add one.'}
        </Body>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  title: { color: colors.text, fontSize: 34, fontWeight: '800' },
  count: { color: colors.text, fontSize: 20, fontWeight: '700', paddingBottom: 4 },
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
  searchIcon: { color: colors.accent, fontSize: 22 },
  searchInput: { flex: 1, color: colors.text, fontSize: 17, paddingVertical: space.md },
  filters: { flexDirection: 'row', gap: space.xs },
  filter: { flex: 1, alignItems: 'center', paddingVertical: space.sm, borderRadius: radius.sm },
  filterOn: { backgroundColor: colors.surface },
  filterText: { color: colors.muted, fontSize: 15, fontWeight: '600' },
  filterTextOn: { color: colors.text },
  list: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  pressed: { opacity: 0.7 },
  names: { flex: 1, gap: 2 },
  nameLine: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  name: { color: colors.text, fontSize: 18, fontWeight: '600', flexShrink: 1 },
  tag: { color: colors.muted, fontSize: 15 },
  sub: { color: colors.muted, fontSize: 14 },
  chevron: { color: colors.muted, fontSize: 22 },
});
