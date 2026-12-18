import { StyleSheet, Text } from 'react-native';

import { colors, radius } from './theme';

const toneColor = { gold: colors.accent, muted: colors.muted, live: colors.win } as const;

/** A small outlined label beside a name, e.g. OWNER, BANK or GUEST. Gold unless a tone says otherwise. */
export function Badge({ title, tone = 'gold' }: { title: string; tone?: keyof typeof toneColor }) {
  const color = toneColor[tone];
  return <Text style={[styles.badge, { color, borderColor: color }]}>{title}</Text>;
}

const styles = StyleSheet.create({
  badge: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 1,
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    overflow: 'hidden',
  },
});
