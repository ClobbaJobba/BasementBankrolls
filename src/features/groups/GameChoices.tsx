import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Badge } from '../../ui/Badge';
import { SectionTitle } from '../../ui/Card';
import { colors, radius, space } from '../../ui/theme';

export interface GameChoice {
  key: string;
  title: string;
  icon: string | null;
  badge: { title: string; tone: 'live' | 'muted' | 'gold' };
  onPress(): void;
}

/** The gold card at the top of New game: one setup that's ready to go, with what to do with it as its children. */
export function ReadyCard({ label, title, detail, children }: { label?: string; title: string; detail: string; children: ReactNode }) {
  return (
    <View style={styles.card}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.detail}>{detail}</Text>
      {children}
    </View>
  );
}

/** One row per game, each going on to setting it up. Now, Later and changing a night all use these, so they stay alike. */
export function GameChoices({ heading, choices }: { heading: string | null; choices: GameChoice[] }) {
  return (
    <>
      {heading ? <SectionTitle>{heading}</SectionTitle> : null}
      {choices.map((c) => (
        <Pressable
          key={c.key}
          accessibilityRole="button"
          accessibilityLabel={c.title}
          onPress={c.onPress}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          {c.icon ? <Text style={styles.icon}>{c.icon}</Text> : null}
          <Text style={styles.rowTitle}>{c.title}</Text>
          <Badge title={c.badge.title} tone={c.badge.tone} />
          <Text style={styles.chev}>›</Text>
        </Pressable>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  card: {
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  label: { color: colors.accent, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  title: { color: colors.text, fontSize: 18, fontWeight: '700' },
  detail: { color: colors.muted, fontSize: 14 },
  icon: { fontSize: 24, color: colors.accent, width: 28, textAlign: 'center' },
  rowTitle: { flex: 1, color: colors.text, fontSize: 17, fontWeight: '700' },
  chev: { color: colors.muted, fontSize: 22 },
  pressed: { opacity: 0.6 },
});
