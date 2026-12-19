import { Children, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { colors, radius, space } from './theme';

/** A card of form rows with hairlines between them, like an iPhone Settings group. Pass TextFields with variant "row". */
export function FormGroup({ children }: { children: ReactNode }) {
  return (
    <View style={styles.card}>
      {Children.toArray(children).map((child, i) => (
        <View key={i} style={i > 0 ? styles.divider : null}>
          {child}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: space.md - 2 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
