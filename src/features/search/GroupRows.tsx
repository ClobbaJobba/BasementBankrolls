import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { followGroup } from '../../api/groupPage';
import { groupCounts, type FoundGroup } from '../../api/groupSearch';
import { Avatar } from '../../ui/Avatar';
import { Pill } from '../../ui/Pill';
import { colors, space } from '../../ui/theme';

/** Follow a group from a suggestion or search; remembers which ones you followed here. */
export function useFollowGroup() {
  const [followed, setFollowed] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  async function toggle(id: string, on: boolean) {
    setBusy(id);
    try {
      await followGroup(id, on);
      setFollowed((f) => ({ ...f, [id]: on }));
    } catch {
      Alert.alert("Couldn't follow", 'Check your connection and try again.');
    } finally {
      setBusy(null);
    }
  }
  return { followed, busy, toggle };
}

/** Follow or Following for a group, as a pill. */
export function FollowGroupPill({ group, state }: { group: FoundGroup; state: ReturnType<typeof useFollowGroup> }) {
  const on = state.followed[group.id] ?? group.following;
  return on ? (
    <Pill title="Following" label={`Following, ${group.name}`} busy={state.busy === group.id} onPress={() => void state.toggle(group.id, false)} />
  ) : (
    <Pill title="Follow" primary label={`Follow, ${group.name}`} busy={state.busy === group.id} onPress={() => void state.toggle(group.id, true)} />
  );
}

/** A group in a list: picture in a gold ring, name, players and followers, and why it's here (gold). */
export function GroupLine({ group, reason, right, first }: { group: FoundGroup; reason: string | null; right?: ReactNode; first: boolean }) {
  return (
    <View style={[styles.row, !first && styles.divider]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${group.name}`}
        onPress={() => router.push(`/group/${group.id}`)}
        style={({ pressed }) => [styles.who, pressed && styles.pressed]}
      >
        <View style={styles.ring}>
          <Avatar name={group.name} path={group.avatarPath} bucket="group-pictures" size={44} />
        </View>
        <View style={styles.names}>
          <Text style={styles.name} numberOfLines={1}>
            {group.name}
          </Text>
          <Text style={styles.sub} numberOfLines={1}>
            {groupCounts(group)}
          </Text>
          {reason ? (
            <Text style={[styles.reason, reason === NO_CONNECTIONS && styles.muted]} numberOfLines={1}>
              {reason}
            </Text>
          ) : null}
        </View>
      </Pressable>
      {right}
    </View>
  );
}

export const NO_CONNECTIONS = 'No connections yet';

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm + 4 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
  pressed: { opacity: 0.6 },
  ring: { borderWidth: 2, borderColor: colors.accent, borderRadius: 999, padding: 1 },
  names: { flex: 1, gap: 1 },
  name: { color: colors.text, fontSize: 16, fontWeight: '700' },
  sub: { color: colors.muted, fontSize: 13 },
  reason: { color: colors.accent, fontSize: 13, fontWeight: '600' },
  muted: { color: colors.muted, fontWeight: '400' },
});
