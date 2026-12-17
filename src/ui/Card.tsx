import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ProfileLink } from './ProfileLink';
import { colors, radius, space } from './theme';

/** A rounded panel. Pass onPress to make the whole card tappable. */
export function Card({ children, onPress, label }: { children: ReactNode; onPress?: () => void; label?: string }) {
  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      >
        {children}
      </Pressable>
    );
  }
  return <View style={styles.card}>{children}</View>;
}

/** A label on the left and a value on the right, inside a card. */
export function Row({
  left,
  aside,
  right,
  sub,
  rightTone,
  leftTone,
  leftUserId,
}: {
  left: string;
  /** Makes the title a person's name that opens their profile when tapped. */
  leftUserId?: string | null;
  /** Small grey text right after the title, on the same line (e.g. when a session ran). */
  aside?: string;
  right?: string;
  sub?: string;
  /** Colours the right-hand text green (win) or red (loss). */
  rightTone?: 'win' | 'loss';
  /** Colours the left-hand text green (win) or red (loss). */
  leftTone?: 'win' | 'loss';
}) {
  return (
    <View style={styles.row}>
      <View style={styles.rowLeft}>
        <Text style={[styles.rowTitle, leftTone && { color: colors[leftTone] }]}>
          {leftUserId ? <ProfileLink userId={leftUserId} name={left} /> : left}
          {aside ? <Text style={styles.rowAside}>{`  ${aside}`}</Text> : null}
        </Text>
        {sub ? <Text style={styles.rowSub}>{sub}</Text> : null}
      </View>
      {right ? (
        <Text style={[styles.rowRight, rightTone && styles.rowTone, rightTone && { color: colors[rightTone] }]}>{right}</Text>
      ) : null}
    </View>
  );
}

export function SectionTitle({ children }: { children: string }) {
  return <Text style={styles.section}>{children}</Text>;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.md,
    gap: space.sm,
  },
  pressed: { opacity: 0.8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  rowLeft: { flex: 1, gap: 2 },
  rowTitle: { color: colors.text, fontSize: 17, fontWeight: '600' },
  rowSub: { color: colors.muted, fontSize: 14 },
  rowAside: { color: colors.muted, fontSize: 14, fontWeight: '400' },
  rowRight: { color: colors.text, fontSize: 17, fontVariant: ['tabular-nums'] },
  rowTone: { fontWeight: '700' },
  section: { color: colors.muted, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8 },
});
