import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { groupCounts, groupReason, type GroupSuggestion } from '../../api/groupSearch';
import { hideSuggestion } from '../../api/people';
import { Avatar } from '../../ui/Avatar';
import { colors, radius, space } from '../../ui/theme';
import { useFollowGroup } from './GroupRows';

/**
 * A suggested group as a card in the feed: its picture and name, players and followers, why it's suggested, and a
 * photo from its latest night with that night's title, so you can tell if it's fun to follow. ✕ hides it for good.
 */
export function GroupSuggestionCard({ group, photoUrl }: { group: GroupSuggestion; photoUrl?: string | null }) {
  const follow = useFollowGroup();
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;

  const reason = groupReason(group);
  const on = follow.followed[group.id] ?? group.following;
  const title = group.latest?.title ?? null;

  function hide() {
    setHidden(true);
    void hideSuggestion('group', group.id).catch(() => undefined);
  }

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.label}>Suggested group</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`Hide ${group.name}`} onPress={hide} hitSlop={10}>
          <Text style={styles.x}>✕</Text>
        </Pressable>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${group.name}`}
        onPress={() => router.push(`/group/${group.id}`)}
        style={({ pressed }) => [styles.who, pressed && styles.pressed]}
      >
        <View style={styles.ring}>
          <Avatar name={group.name} path={group.avatarPath} bucket="group-pictures" size={56} />
        </View>
        <View style={styles.names}>
          <Text style={styles.name} numberOfLines={1}>
            {group.name}
          </Text>
          <Text style={styles.sub}>{groupCounts(group)}</Text>
        </View>
      </Pressable>
      {reason ? <Text style={styles.reason}>{reason}</Text> : null}
      {photoUrl ? (
        <View style={styles.photo}>
          <Image source={{ uri: photoUrl }} style={styles.fill} contentFit="cover" accessibilityLabel={title ? `Photo: ${title}` : 'Photo from their latest night'} />
          {title ? (
            <View style={styles.chip}>
              <Text style={styles.chipText} numberOfLines={1}>
                {title}
              </Text>
            </View>
          ) : null}
        </View>
      ) : title ? (
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
      ) : null}
      <View style={styles.buttons}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={on ? `Following, ${group.name}` : `Follow, ${group.name}`}
          accessibilityState={{ busy: follow.busy === group.id }}
          onPress={() => void follow.toggle(group.id, !on)}
          style={({ pressed }) => [styles.button, on ? styles.outline : styles.primary, pressed && styles.pressed]}
        >
          <Text style={[styles.buttonText, !on && styles.primaryText]}>{on ? 'Following' : 'Follow'}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`See ${group.name}`}
          onPress={() => router.push(`/group/${group.id}`)}
          style={({ pressed }) => [styles.button, styles.outline, pressed && styles.pressed]}
        >
          <Text style={styles.buttonText}>See the group</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#5A4A1E',
    gap: space.sm + 2,
    overflow: 'hidden',
  },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { color: colors.accent, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  x: { color: colors.muted, fontSize: 16, fontWeight: '700' },
  who: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  pressed: { opacity: 0.6 },
  ring: { borderWidth: 2, borderColor: colors.accent, borderRadius: 999, padding: 1 },
  names: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 18, fontWeight: '800' },
  sub: { color: colors.muted, fontSize: 14 },
  reason: { color: colors.accent, fontSize: 15, fontWeight: '600' },
  photo: { height: 200, marginHorizontal: -space.md, backgroundColor: colors.background },
  fill: { width: '100%', height: '100%' },
  chip: {
    position: 'absolute',
    top: space.sm + 2,
    left: space.sm + 2,
    maxWidth: '80%',
    paddingHorizontal: space.sm + 2,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.65)',
  },
  chipText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  title: { color: colors.text, fontSize: 17, fontWeight: '700' },
  buttons: { flexDirection: 'row', gap: space.sm },
  button: { flex: 1, alignItems: 'center', paddingVertical: space.sm + 2, borderRadius: radius.sm + 2 },
  primary: { backgroundColor: colors.accent },
  outline: { borderWidth: 1, borderColor: colors.border },
  buttonText: { color: colors.text, fontSize: 15, fontWeight: '800' },
  primaryText: { color: colors.background },
});
