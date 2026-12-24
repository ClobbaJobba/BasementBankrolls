import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { approveJoinRequest, declineJoinRequest, listMyJoinRequests, type MyJoinRequest } from '../../api/groups';
import { listIncomingRequests, respondFollowRequest, type PersonSummary } from '../../api/people';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { EmptyState } from '../../ui/EmptyState';
import { Pill } from '../../ui/Pill';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { colors, radius, space } from '../../ui/theme';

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

/** One person waiting on you: picture, name and @username (and the group, for a join), with the answer pill and ✕. */
function RequestLine({
  userId,
  name,
  sub,
  avatarPath,
  yes,
  busy,
  first,
  onAnswer,
}: {
  userId: string;
  name: string;
  sub: string;
  avatarPath?: string | null;
  yes: string;
  busy: boolean;
  first: boolean;
  onAnswer(accept: boolean): void;
}) {
  return (
    <View style={[styles.row, !first && styles.divider]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${name}`}
        onPress={() => router.push(`/user/${userId}`)}
        style={({ pressed }) => [styles.who, pressed && styles.pressed]}
      >
        <Avatar name={name} path={avatarPath} size={40} />
        <View style={styles.names}>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          <Text style={styles.sub} numberOfLines={2}>
            {sub}
          </Text>
        </View>
      </Pressable>
      <View style={styles.pair}>
        <Pill title={yes} primary busy={busy} onPress={() => onAnswer(true)} label={`${yes} ${name}`} />
        <Pill title="✕" onPress={() => onAnswer(false)} label={`Decline ${name}`} />
      </View>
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
          <View style={[styles.card, styles.goldCard]}>
            {incoming.map(({ p }, i) => (
              <RequestLine
                key={`follow:${p.id}`}
                userId={p.id}
                name={p.displayName}
                sub={`@${p.username}`}
                avatarPath={p.avatarPath}
                yes="Accept"
                busy={busy === `follow:${p.id}`}
                first={i === 0}
                onAnswer={(accept) => void settle(`follow:${p.id}`, () => respondFollowRequest(p.id, accept))}
              />
            ))}
          </View>
        </>
      ) : null}

      {joins.length > 0 ? (
        <>
          <Text style={styles.section}>{`Join requests · ${joins.length}`}</Text>
          <View style={styles.card}>
            {joins.map((r, i) => {
              const key = `join:${r.groupId}:${r.userId}`;
              return (
                <RequestLine
                  key={key}
                  userId={r.userId}
                  name={r.displayName || r.username}
                  sub={`@${r.username} · ${r.groupName}`}
                  yes="Approve"
                  busy={busy === key}
                  first={i === 0}
                  onAnswer={(accept) =>
                    void settle(key, () => (accept ? approveJoinRequest(r.groupId, r.userId) : declineJoinRequest(r.groupId, r.userId)))
                  }
                />
              );
            })}
          </View>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  gold: { color: colors.accent },
  card: {
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  goldCard: { borderColor: '#5A4A1E' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm + 2 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
  pressed: { opacity: 0.6 },
  names: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  sub: { color: colors.muted, fontSize: 13 },
  pair: { flexDirection: 'row', gap: space.xs + 2 },
});
