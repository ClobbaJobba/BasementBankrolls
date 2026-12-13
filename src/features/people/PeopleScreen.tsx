import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  listFriends,
  listIncomingRequests,
  respondFollowRequest,
  respondFriendRequest,
  searchUsers,
  type PersonSummary,
} from '../../api/people';
import { useAuth } from '../../lib/auth';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Card, Row, SectionTitle } from '../../ui/Card';
import { Screen } from '../../ui/Screen';
import { TextField } from '../../ui/TextField';
import { Body } from '../../ui/Title';
import { FeedList } from '../feed/FeedList';
import { colors, space } from '../../ui/theme';

const openProfile = (id: string) => router.push(`/user/${id}`);

/**
 * The Account tab: your profile (and Settings), finding people, requests waiting for you,
 * your friends, and your own posts from the sessions you've played.
 */
export function PeopleScreen() {
  const { profile } = useAuth();
  const [query, setQuery] = useState('');
  const results = useAsync(() => searchUsers(query), [query]);
  const requests = useAsync(listIncomingRequests, []);
  const friends = useAsync(listFriends, []);

  useFocusEffect(
    useCallback(() => {
      void requests.reload();
      void friends.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  function answer(kind: 'friend' | 'follow', p: PersonSummary, accept: boolean) {
    (kind === 'friend' ? respondFriendRequest(p.id, accept) : respondFollowRequest(p.id, accept)).then(
      () => Promise.all([requests.reload(), friends.reload()]),
      () => Alert.alert('Something went wrong', 'Check your connection and try again.'),
    );
  }

  const incoming = [
    ...(requests.data?.friends ?? []).map((p) => ({ kind: 'friend' as const, p, label: 'wants to be friends' })),
    ...(requests.data?.follows ?? []).map((p) => ({ kind: 'follow' as const, p, label: 'wants to follow you' })),
  ];

  return (
    <Screen scroll>
      {profile ? (
        <Card onPress={() => openProfile(profile.id)} label="Your profile">
          <View style={styles.meRow}>
            <View style={styles.flex}>
              <Row left={profile.display_name} sub={`@${profile.username} · ${profile.visibility === 'public' ? 'Public' : 'Private'} profile`} />
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Settings" onPress={() => router.push('/settings')} hitSlop={12}>
              <Text style={styles.gear}>⚙︎</Text>
            </Pressable>
          </View>
        </Card>
      ) : null}

      <TextField
        label="Find people"
        placeholder="Search by username"
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
        autoCorrect={false}
      />
      {query.trim() !== '' && results.data && results.data.length === 0 ? <Body muted>Nobody found with that username.</Body> : null}
      {query.trim() !== ''
        ? (results.data ?? []).map((p) => (
            <Card key={p.id} onPress={() => openProfile(p.id)} label={`Open ${p.displayName}`}>
              <Row left={p.displayName} sub={`@${p.username}`} />
            </Card>
          ))
        : null}

      {incoming.length > 0 ? <SectionTitle>{`Requests (${incoming.length})`}</SectionTitle> : null}
      {incoming.map(({ kind, p, label }) => (
        <Card key={`${kind}:${p.id}`}>
          <Row left={p.displayName} sub={`@${p.username} ${label}`} />
          <View style={styles.actions}>
            <View style={styles.flex}>
              <Button title="Accept" onPress={() => answer(kind, p, true)} />
            </View>
            <View style={styles.flex}>
              <Button title="Decline" variant="secondary" onPress={() => answer(kind, p, false)} />
            </View>
          </View>
        </Card>
      ))}

      <SectionTitle>{`Friends (${friends.data?.length ?? 0})`}</SectionTitle>
      {friends.data && friends.data.length === 0 ? <Body muted>Search for a username above to add friends.</Body> : null}
      {(friends.data ?? []).map((p) => (
        <Card key={p.id} onPress={() => openProfile(p.id)} label={`Open ${p.displayName}`}>
          <Row left={p.displayName} sub={`@${p.username}`} />
        </Card>
      ))}

      {profile ? (
        <>
          <SectionTitle>Your posts</SectionTitle>
          <FeedList view="people" userId={profile.id} emptyText="Your posts appear here after each session you play." />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  meRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1 },
  gear: { color: colors.muted, fontSize: 24 },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
});
