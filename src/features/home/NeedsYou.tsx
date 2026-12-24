import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Pill } from '../../ui/Pill';
import { colors, radius, space } from '../../ui/theme';

export interface NeedsYouItem {
  key: string;
  title: string;
  detail: string;
  /** Opens the place to deal with it. */
  onPress(): void;
  /** Deals with it right here, instead of the ›. */
  action?: { title: string; busy?: boolean; onPress(): void };
  /** Buttons that need the full width, under the text (In / Maybe / Out). */
  below?: ReactNode;
}

/** The gold card at the top of Games: everything waiting on you, whether you host or play. Hidden when there's nothing. */
export function NeedsYou({ items }: { items: NeedsYouItem[] }) {
  if (items.length === 0) return null;
  return (
    <View style={styles.card}>
      <Text style={styles.heading} accessibilityRole="header">{`Needs you · ${items.length}`}</Text>
      {items.map((item, i) => (
        <View key={item.key} style={i > 0 && styles.divider}>
          <View style={styles.row}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${item.title}, ${item.detail}`}
            onPress={item.onPress}
            style={({ pressed }) => [styles.names, pressed && styles.pressed]}
          >
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.detail}>{item.detail}</Text>
          </Pressable>
          {item.action ? (
            <Pill title={item.action.title} primary busy={item.action.busy} onPress={item.action.onPress} label={`${item.action.title}: ${item.title}`} />
          ) : (
            <Text style={styles.chevron}>›</Text>
          )}
          </View>
          {item.below ? <View style={styles.below}>{item.below}</View> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingHorizontal: space.md,
    paddingTop: space.md - 4,
    paddingBottom: space.xs,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#5A4A1E',
  },
  heading: { color: colors.accent, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 2, paddingVertical: space.sm + 2 },
  below: { paddingBottom: space.sm + 4 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  names: { flex: 1, gap: 2 },
  pressed: { opacity: 0.6 },
  title: { color: colors.text, fontSize: 15, fontWeight: '600' },
  detail: { color: colors.muted, fontSize: 13 },
  chevron: { color: colors.muted, fontSize: 22 },
});
