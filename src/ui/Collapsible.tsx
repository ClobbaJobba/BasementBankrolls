import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, space } from './theme';

/** A section whose title opens and closes it: "›" when closed, "⌄" when open. */
export function Collapsible({ title, initiallyOpen = false, children }: { title: string; initiallyOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((o) => !o)}
        style={styles.head}
        hitSlop={8}
      >
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.chevron}>{open ? '⌄' : '›'}</Text>
      </Pressable>
      {open ? <View style={styles.body}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  title: { color: colors.text, fontSize: 20, fontWeight: '800' },
  chevron: { color: colors.accent, fontSize: 22, fontWeight: '800', lineHeight: 24 },
  body: { gap: space.md },
});
