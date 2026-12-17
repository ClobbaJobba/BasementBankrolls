import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { approveJoinRequest, declineJoinRequest, listMyJoinRequests, type MyJoinRequest } from '../../api/groups';
import { listIncomingRequests, respondFollowRequest, respondFriendRequest, type PersonSummary } from '../../api/people';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Card, SectionTitle } from '../../ui/Card';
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

/** Everything that needs your answer: people asking to be friends or follow you, and people asking to join groups you run. */
export async function loadAllRequests() {
  const [people, joins] = await Promise.all([listIncomingRequests(), listMyJoinRequests()]);
  return { people, joins };
}

/** How many requests are waiting, for the badge on the top bar and in the menu. */
export function requestCount(data: Awaited<ReturnType<typeof loadAllRequests>> | null | undefined): number {
  return incomingList(data?.people).length + (data?.joins.length ?? 0);
}

/** Accept and Decline, side by side. */
function Answer({ onAnswer }: { onAnswer(accept: boolean): void }) {
  return (
    <View style={styles.actions}>
      <View style={styles.flex}>
        <Button title="Accept" onPress={() => onAnswer(true)} />
      </View>
      <View style={styles.flex}>
        <Button title="Decline" variant="secondary" onPress={() => onAnswer(false)} />
      </View>
    </View>
  );
}

/**
 * Requests (route /requests, opened from the side menu): friend and follow requests, then
 * requests to join any group you own or admin.
 */
export function FriendRequestsScreen() {
  const requests = useAsync(loadAllRequests, []);

  useFocusEffect(
    useCallback(() => {
      void requests.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (requests.loading && !requests.data) return <Loading />;
  if (!requests.data) return <ErrorView onRetry={requests.reload} />;

  function settle(work: Promise<void>) {
    work.then(
      () => requests.reload(),
      () => Alert.alert('Something went wrong', 'Check your connection and try again.'),
    );
  }

  const incoming = incomingList(requests.data.people);
  const joins: MyJoinRequest[] = requests.data.joins;
  return (
    <Screen scroll>
      {incoming.length === 0 && joins.length === 0 ? <Body muted>No requests right now.</Body> : null}
      {incoming.length > 0 && joins.length > 0 ? <SectionTitle>People</SectionTitle> : null}
      {incoming.map(({ kind, p, label }) => (
        <Card key={`${kind}:${p.id}`}>
          <PersonRow name={p.displayName} username={`${p.username} ${label}`} avatarPath={p.avatarPath} onPress={() => router.push(`/user/${p.id}`)} />
          <Answer
            onAnswer={(accept) => settle(kind === 'friend' ? respondFriendRequest(p.id, accept) : respondFollowRequest(p.id, accept))}
          />
        </Card>
      ))}
      {joins.length > 0 ? <SectionTitle>Group join requests</SectionTitle> : null}
      {joins.map((r) => (
        <Card key={`join:${r.groupId}:${r.userId}`}>
          <PersonRow
            name={r.displayName}
            username={`${r.username} wants to join ${r.groupName}`}
            onPress={() => router.push(`/user/${r.userId}`)}
          />
          <Answer
            onAnswer={(accept) => settle(accept ? approveJoinRequest(r.groupId, r.userId) : declineJoinRequest(r.groupId, r.userId))}
          />
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: space.sm },
  flex: { flex: 1 },
});
