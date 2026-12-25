import { Children, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { space } from './theme';

/** Buttons sharing a row evenly, like the ones at the foot of a page's hero card. Give each Button `snug`. */
export function ButtonPair({ children }: { children: ReactNode }) {
  return (
    <View style={styles.row}>
      {Children.toArray(children).map((child, i) => (
        <View key={i} style={styles.flex}>
          {child}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.sm, marginTop: space.xs },
  flex: { flex: 1 },
});
