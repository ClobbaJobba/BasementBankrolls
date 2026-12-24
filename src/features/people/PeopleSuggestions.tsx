import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { followUser, hideSuggestion, suggestionReason, type PersonSuggestion } from '../../api/people';
import { Avatar } from '../../ui/Avatar';
import { colors, radius, space } from '../../ui/theme';

type FollowState = 'active' | 'pending' | null;

/** Follow someone from a suggestion; the pill then says Following, or Requested for a private profile. */
export function useFollowFromSuggestion() {
  const [status, setStatus] = useState<Record<string, FollowState>>({});
  const [busy, setBusy] = useState<string | null>(null);
  async function follow(id: string) {
    setBusy(id);
    try {
      const next = await followUser(id);
      setStatus((s) => ({ ...s, [id]: next }));
    } catch {
      Alert.alert("Couldn't follow", 'Check your connection and try again.');
    } finally {
      setBusy(null);
    }
  }
  return { status, busy, follow };
}

/** Follow, Following or Requested. */
export function followTitle(state: FollowState, followsMe = false): string {
  if (state === 'active') return 'Following';
  if (state === 'pending') return 'Requested';
  return followsMe ? 'Follow back' : 'Follow';
}

/**
 * People you may know, as one card in the feed: a row you swipe sideways, each with their picture, name, @username,
 * who you have in common and Follow. ✕ hides everyone in the card for good.
 */
export function PeopleYouMayKnowCard({ people, onHidden }: { people: PersonSuggestion[]; onHidden?: () => void }) {
  const { status, busy, follow } = useFollowFromSuggestion();
  const [hidden, setHidden] = useState(false);
  if (hidden || people.length === 0) return null;

  function hide() {
    setHidden(true);
    void Promise.all(people.map((p) => hideSuggestion('person', p.id))).then(onHidden, () => undefined);
  }

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.title}>People you may know</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Hide these suggestions" onPress={hide} hitSlop={10}>
          <Text style={styles.x}>✕</Text>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {people.map((p) => {
          const reason = suggestionReason(p);
          const state = status[p.id] ?? null;
          return (
            <View key={p.id} style={styles.tile}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Open ${p.displayName}`}
                onPress={() => router.push(`/user/${p.id}`)}
                style={({ pressed }) => [styles.who, pressed && styles.pressed]}
              >
                <Avatar name={p.displayName} path={p.avatarPath} size={60} />
                <Text style={styles.name} numberOfLines={1}>
                  {p.displayName}
                </Text>
                <Text style={styles.user} numberOfLines={1}>{`@${p.username}`}</Text>
                {reason ? (
                  <Text style={styles.reason} numberOfLines={2}>
                    {reason}
                  </Text>
                ) : null}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${followTitle(state)}, ${p.displayName}`}
                accessibilityState={{ busy: busy === p.id }}
                disabled={state !== null || busy === p.id}
                onPress={() => void follow(p.id)}
                style={({ pressed }) => [styles.follow, state !== null && styles.followDone, pressed && styles.pressed]}
              >
                <Text style={[styles.followText, state !== null && styles.followDoneText]}>{followTitle(state)}</Text>
              </Pressable>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingVertical: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#5A4A1E',
    gap: space.sm + 2,
  },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: space.md },
  title: { color: colors.accent, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  x: { color: colors.muted, fontSize: 16, fontWeight: '700' },
  row: { gap: space.sm + 2, paddingHorizontal: space.md },
  tile: {
    width: 156,
    padding: space.sm + 4,
    borderRadius: radius.md,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    gap: space.sm,
  },
  who: { alignItems: 'center', gap: 3, alignSelf: 'stretch', flex: 1 },
  pressed: { opacity: 0.6 },
  name: { color: colors.text, fontSize: 16, fontWeight: '700', marginTop: 4 },
  user: { color: colors.muted, fontSize: 13 },
  reason: { color: colors.accent, fontSize: 13, fontWeight: '600', textAlign: 'center' },
  follow: { alignSelf: 'stretch', alignItems: 'center', paddingVertical: 8, borderRadius: radius.sm + 2, backgroundColor: colors.accent },
  followDone: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.border },
  followText: { color: colors.background, fontSize: 14, fontWeight: '800' },
  followDoneText: { color: colors.text },
});
