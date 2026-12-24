import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Avatar } from '../../ui/Avatar';
import { colors, radius, space } from '../../ui/theme';

/** The rounded card a group's page opens with. */
export function HeroCard({ children }: { children: ReactNode }) {
  return <View style={styles.hero}>{children}</View>;
}

/** A group's picture in a gold ring, its name and a line about it. */
export function GroupHead({ name, avatar, detail, badge }: { name: string; avatar: string | null; detail: ReactNode; badge?: ReactNode }) {
  return (
    <View style={styles.head}>
      <View style={styles.ring}>
        <Avatar name={name} path={avatar} bucket="group-pictures" size={56} />
      </View>
      <View style={styles.flex}>
        <View style={styles.nameLine}>
          <Text style={styles.name} accessibilityRole="header">
            {name}
          </Text>
          {badge}
        </View>
        <Text style={styles.detail}>{detail}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    padding: space.md,
    gap: space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1 },
  ring: { borderWidth: 2, borderColor: colors.accent, borderRadius: 999, padding: 1 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  name: { color: colors.text, fontSize: 20, fontWeight: '800', flexShrink: 1 },
  detail: { color: colors.muted, fontSize: 14, marginTop: 2 },
});
