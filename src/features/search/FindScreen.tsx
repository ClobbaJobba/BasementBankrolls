import { router, Stack } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import {
  findPeople,
  hideSuggestion,
  listPeopleYouMayKnow,
  suggestionReason,
  type FoundPerson,
  type PersonSuggestion,
} from '../../api/people';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { SectionTitle } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import { HeaderTextButton } from '../../ui/HeaderTextButton';
import { Pill } from '../../ui/Pill';
import { Screen } from '../../ui/Screen';
import { SkeletonCard } from '../../ui/Skeleton';
import { colors, radius, space } from '../../ui/theme';
import { followTitle, useFollowFromSuggestion } from '../people/PeopleSuggestions';

/** Why someone turned up in search, when there's something to say. */
export function foundReason(p: FoundPerson): string | null {
  if (p.iFollow === 'active' && p.followsMe) return 'Friends';
  if (p.followsMe) return 'Follows you';
  if (p.mutualCount === 1) return '1 friend in common';
  if (p.mutualCount > 1) return `${p.mutualCount} friends in common`;
  return null;
}

/**
 * Find (route /find, from the Players tab's + and the Feed): search people by name or username. Before you type it
 * shows people you may know, closest connections first, each saying why and with ✕ to hide them for good.
 */
export function FindScreen() {
  const [query, setQuery] = useState('');
  const searching = query.trim() !== '';
  const results = useAsync(() => findPeople(query), [query]);
  const suggestions = useAsync(() => listPeopleYouMayKnow(20), []);
  const [hidden, setHidden] = useState<string[]>([]);
  const { status, busy, follow } = useFollowFromSuggestion();

  function hide(p: PersonSuggestion) {
    setHidden((h) => [...h, p.id]);
    void hideSuggestion('person', p.id).catch(() => setHidden((h) => h.filter((id) => id !== p.id)));
  }

  const header = (
    <View style={[styles.search, searching && styles.searchOn]}>
      <SymbolView name="magnifyingglass" size={18} tintColor={colors.accent} fallback={<Text style={styles.glyph}>⌕</Text>} />
      <TextInput
        accessibilityLabel="Search people"
        placeholder="Search people by name"
        placeholderTextColor={colors.muted}
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
        returnKeyType="search"
        style={styles.input}
      />
      {searching ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQuery('')} hitSlop={10}>
          <Text style={styles.clear}>✕</Text>
        </Pressable>
      ) : null}
    </View>
  );

  const pill = (id: string, name: string, state: 'active' | 'pending' | null, followsMe = false) => {
    const title = followTitle(state, followsMe);
    return state ? (
      <Pill title={title} label={`${title}, ${name}`} onPress={() => router.push(`/user/${id}`)} />
    ) : (
      <Pill title={title} primary busy={busy === id} label={`${title}, ${name}`} onPress={() => void follow(id)} />
    );
  };

  const line = (p: { id: string; displayName: string; username: string; avatarPath?: string | null }, reason: string | null, right: ReactNode, i: number) => (
    <View key={p.id} style={[styles.row, i > 0 && styles.divider]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${p.displayName}`}
        onPress={() => router.push(`/user/${p.id}`)}
        style={({ pressed }) => [styles.who, pressed && styles.pressed]}
      >
        <Avatar name={p.displayName} path={p.avatarPath} size={42} />
        <View style={styles.names}>
          <Text style={styles.name} numberOfLines={1}>
            {p.displayName}
          </Text>
          <Text style={styles.user} numberOfLines={1}>{`@${p.username}`}</Text>
          {reason ? (
            <Text style={styles.reason} numberOfLines={1}>
              {reason}
            </Text>
          ) : null}
        </View>
      </Pressable>
      {right}
    </View>
  );

  let body: ReactNode;
  if (searching) {
    const found = results.data ?? [];
    if (results.loading && !results.data) body = <SkeletonCard />;
    else if (found.length === 0) body = <EmptyState emoji="🤷" title="No one by that name" text="Check the spelling and try again." />;
    else
      body = (
        <View style={styles.card}>
          {found.map((p, i) => line(p, foundReason(p), pill(p.id, p.displayName, status[p.id] ?? p.iFollow, p.followsMe), i))}
        </View>
      );
  } else {
    const people = (suggestions.data ?? []).filter((p) => !hidden.includes(p.id));
    if (suggestions.loading && !suggestions.data) body = <SkeletonCard />;
    else if (people.length === 0) body = <EmptyState emoji="🔎" title="Find people" text="Type a name or username to search." />;
    else
      body = (
        <>
          <SectionTitle>People you may know</SectionTitle>
          <View style={styles.card}>
            {people.map((p, i) =>
              line(
                p,
                suggestionReason(p),
                <View style={styles.pair}>
                  {pill(p.id, p.displayName, status[p.id] ?? null)}
                  <Pill title="✕" label={`Hide ${p.displayName}`} onPress={() => hide(p)} />
                </View>,
                i,
              ),
            )}
          </View>
        </>
      );
  }

  return (
    <Screen scroll header={header}>
      <Stack.Screen options={{ title: 'Find', headerLeft: () => <HeaderTextButton title="Cancel" onPress={() => router.back()} /> }} />
      {body}
    </Screen>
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
  searchOn: { borderColor: colors.accent },
  glyph: { color: colors.accent, fontSize: 20 },
  input: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: space.sm + 4 },
  clear: { color: colors.muted, fontSize: 15, fontWeight: '700' },
  card: {
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm + 2 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
  pressed: { opacity: 0.6 },
  names: { flex: 1, gap: 1 },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  user: { color: colors.muted, fontSize: 13 },
  reason: { color: colors.accent, fontSize: 13, fontWeight: '600' },
  pair: { flexDirection: 'row', gap: space.xs + 2 },
});
