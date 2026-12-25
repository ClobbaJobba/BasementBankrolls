import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { approveJoinRequest, declineJoinRequest, listMyJoinRequests, type MyJoinRequest } from '../../api/groups';
import { listIncomingRequests, respondFollowRequest, type PersonSummary } from '../../api/people';
import { useAsync } from '../../lib/useAsync';
import { EmptyState } from '../../ui/EmptyState';
import { PersonCard, PersonRow } from '../../ui/PersonRow';
import { Pill } from '../../ui/Pill';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { colors, space } from '../../ui/theme';

/** The people waiting for you: follow requests to your private profile. */
export function incomingList(data: { follows: PersonSummary[] } | null | undefined) {
  return (data?.follows ?? []).map((p) => ({ kind: 'follow' as const, p, label: 'wants to follow you' }));
}

/** Everything that needs your answer: people asking to follow you, and people asking to join groups you run. */
export async function loadAllRequests() {
  const [people, joins] = await Promise.all([listIncomingRequests(), listMyJoinRequests()]);
  return { people, joins };
}

/** How many requests are waiting, for the badge on the top bar and in the menu. */
export function requestCount(data: Awaited<ReturnType<typeof loadAllRequests>> | null | undefined): number {
  return incomingList(data?.people).length + (data?.joins.length ?? 0);
}

/** The answers to someone waiting on you: Accept or Approve, and ✕. */
function AnswerPills({ name, yes, busy, onAnswer }: { name: string; yes: string; busy: boolean; onAnswer(accept: boolean): void }) {
  return (
    <View style={styles.pair}>
      <Pill title={yes} primary busy={busy} onPress={() => onAnswer(true)} label={`${yes} ${name}`} />
      <Pill title="✕" onPress={() => onAnswer(false)} label={`Decline ${name}`} />
    </View>
  );
}

/**
 * Requests (route /requests, from You): follow requests in a gold card, then requests to join any group you own or
 * admin, each with Accept or Approve and ✕. Nothing waiting shows an All caught up card.
 */
export function FriendRequestsScreen() {
  const requests = useAsync(loadAllRequests, []);
  const [busy, setBusy] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      void requests.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (requests.loading && !requests.data) return <Loading />;
  if (!requests.data) return <ErrorView onRetry={requests.reload} />;

  async function settle(key: string, work: () => Promise<void>) {
    setBusy(key);
    try {
      await work();
      await requests.reload();
    } catch {
      Alert.alert('Something went wrong', 'Check your connection and try again.');
    } finally {
      setBusy(null);
    }
  }

  const incoming = incomingList(requests.data.people);
  const joins: MyJoinRequest[] = requests.data.joins;

  return (
    <Screen scroll>
      {incoming.length === 0 && joins.length === 0 ? (
        <EmptyState emoji="📬" title="All caught up" text="Follow and join requests show up here." />
      ) : null}

      {incoming.length > 0 ? (
        <>
          <Text style={[styles.section, styles.gold]}>{`Follow requests · ${incoming.length}`}</Text>
          <PersonCard gold>
            {incoming.map(({ p }, i) => (
              <PersonRow
                key={`follow:${p.id}`}
                userId={p.id}
                name={p.displayName}
                sub={`@${p.username}`}
                avatarPath={p.avatarPath}
                first={i === 0}
                right={
                  <AnswerPills
                    name={p.displayName}
                    yes="Accept"
                    busy={busy === `follow:${p.id}`}
                    onAnswer={(accept) => void settle(`follow:${p.id}`, () => respondFollowRequest(p.id, accept))}
                  />
                }
              />
            ))}
          </PersonCard>
        </>
      ) : null}

      {joins.length > 0 ? (
        <>
          <Text style={styles.section}>{`Join requests · ${joins.length}`}</Text>
          <PersonCard>
            {joins.map((r, i) => {
              const key = `join:${r.groupId}:${r.userId}`;
              const name = r.displayName || r.username;
              return (
                <PersonRow
                  key={key}
                  userId={r.userId}
                  name={name}
                  sub={`@${r.username}`}
                  line={r.groupName}
                  first={i === 0}
                  right={
                    <AnswerPills
                      name={name}
                      yes="Approve"
                      busy={busy === key}
                      onAnswer={(accept) => void settle(key, () => (accept ? approveJoinRequest(r.groupId, r.userId) : declineJoinRequest(r.groupId, r.userId)))}
                    />
                  }
                />
              );
            })}
          </PersonCard>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  gold: { color: colors.accent },
  pair: { flexDirection: 'row', gap: space.xs + 2 },
});
