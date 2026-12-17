import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { listIncomingRequests, respondFollowRequest, respondFriendRequest, type PersonSummary } from '../../api/people';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { PersonRow } from '../../ui/PersonRow';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { space } from '../../ui/theme';
import { Body } from '../../ui/Title';

/** The requests waiting for you, as one list: friend requests, then follow requests. */
export function incomingList(data: { friends: PersonSummary[]; follows: PersonSummary[] } | null | undefined) {
  return [
    ...(data?.friends ?? []).map((p) => ({ kind: 'friend' as const, p, label: 'wants to be friends' })),
    ...(data?.follows ?? []).map((p) => ({ kind: 'follow' as const, p, label: 'wants to follow you' })),
  ];
}

/** Friend requests (route /requests): everyone asking to be your friend or to follow you. */
export function FriendRequestsScreen() {
  const requests = useAsync(listIncomingRequests, []);

  useFocusEffect(
    useCallback(() => {
      void requests.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (requests.loading && !requests.data) return <Loading />;
  if (!requests.data) return <ErrorView onRetry={requests.reload} />;

  function answer(kind: 'friend' | 'follow', p: PersonSummary, accept: boolean) {
    (kind === 'friend' ? respondFriendRequest(p.id, accept) : respondFollowRequest(p.id, accept)).then(
      () => requests.reload(),
      () => Alert.alert('Something went wrong', 'Check your connection and try again.'),
    );
  }

  const incoming = incomingList(requests.data);
  return (
    <Screen scroll>
      {incoming.length === 0 ? <Body muted>No requests right now.</Body> : null}
      {incoming.map(({ kind, p, label }) => (
        <Card key={`${kind}:${p.id}`}>
          <PersonRow name={p.displayName} username={`${p.username} ${label}`} avatarPath={p.avatarPath} onPress={() => router.push(`/user/${p.id}`)} />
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: space.sm },
  flex: { flex: 1 },
});
