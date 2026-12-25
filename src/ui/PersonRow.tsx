import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from './Avatar';
import { SkeletonBlock } from './Skeleton';
import { colors, radius, space } from './theme';

/** The card a list of PersonRows sits in. */
export function PersonCard({ children, gold }: { children: ReactNode; /** Waiting on you. */ gold?: boolean }) {
  return <View style={[styles.card, gold && styles.goldCard]}>{children}</View>;
}

/**
 * A person in a list, the same everywhere: picture, name (and badges), a grey line, and maybe one
 * more. Tapping them opens their profile (or `onPress`, for a guest's page). What you can do about them goes on the right, as
 * pills or a ••• menu.
 */
export function PersonRow({
  userId,
  name,
  avatarPath,
  badges,
  sub,
  line,
  reason,
  right,
  first,
  label,
  onPress,
}: {
  userId?: string;
  name: string;
  avatarPath?: string | null;
  badges?: ReactNode;
  /** Under the name, in grey: usually their @username. */
  sub: string;
  /** Your record with them, or how you know them. */
  line?: string | null;
  /** Why they're suggested, in gold. */
  reason?: string | null;
  right?: ReactNode;
  first: boolean;
  /** What VoiceOver says instead of "Open Ryan". */
  label?: string;
  onPress?: () => void;
}) {
  return (
    <View style={[styles.row, !first && styles.divider]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label ?? `Open ${name}`}
        onPress={onPress ?? (() => router.push(`/user/${userId}`))}
        style={({ pressed }) => [styles.who, pressed && styles.pressed]}
      >
        <Avatar name={name} path={avatarPath} size={42} />
        <View style={styles.names}>
          <View style={styles.nameLine}>
            <Text style={styles.name} numberOfLines={1}>
              {name}
            </Text>
            {badges}
          </View>
          <Text style={styles.sub} numberOfLines={1}>
            {sub}
          </Text>
          {line ? (
            <Text style={styles.line} numberOfLines={2}>
              {line}
            </Text>
          ) : null}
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
}

/** Placeholder rows while a list of people loads. */
export function PersonRowsSkeleton() {
  return (
    <View style={styles.card} accessible accessibilityLabel="Loading">
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={[styles.row, i > 0 && styles.divider]}>
          <SkeletonBlock width={42} height={42} round />
          <View style={[styles.names, styles.skeleton]}>
            <SkeletonBlock width="50%" height={14} />
            <SkeletonBlock width="70%" height={12} />
          </View>
          <SkeletonBlock width={72} height={28} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { paddingHorizontal: space.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  goldCard: { borderColor: '#5A4A1E' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm + 2 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
  pressed: { opacity: 0.6 },
  names: { flex: 1, gap: 2 },
  skeleton: { marginLeft: space.sm },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  name: { color: colors.text, fontSize: 16, fontWeight: '600', flexShrink: 1 },
  sub: { color: colors.muted, fontSize: 13 },
  line: { color: colors.text, fontSize: 13 },
  reason: { color: colors.accent, fontSize: 13, fontWeight: '600' },
});
