import { Image } from 'expo-image';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, space } from '../../ui/theme';

export interface PhotoTile {
  key: string;
  url: string | undefined;
  label: string;
  onLongPress?: () => void;
}

/** Square photo tiles with a dashed Add photo tile at the end (Your night, New log). */
export function PhotoGrid({
  tiles,
  add,
}: {
  tiles: PhotoTile[];
  /** Shows the Add photo tile, with how many of yours there are out of the most allowed. */
  add?: { count: number; max: number; busy?: boolean; onPress(): void } | null;
}) {
  return (
    <View style={styles.grid}>
      {tiles.map((t) => (
        <Pressable
          key={t.key}
          onLongPress={t.onLongPress}
          accessibilityLabel={t.label}
          accessibilityHint={t.onLongPress ? 'Long press for options' : undefined}
          style={styles.tile}
        >
          {t.url ? <Image source={{ uri: t.url }} style={styles.fill} contentFit="cover" /> : null}
        </Pressable>
      ))}
      {add ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Add a photo (${add.count}/${add.max})`}
          onPress={add.onPress}
          disabled={add.busy}
          style={({ pressed }) => [styles.tile, styles.add, pressed && styles.pressed]}
        >
          {add.busy ? (
            <ActivityIndicator color={colors.accent} />
          ) : (
            <>
              <Text style={styles.plus}>+</Text>
              <Text style={styles.addText}>Add photo</Text>
              <Text style={styles.addCount}>{`${add.count}/${add.max}`}</Text>
            </>
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

const TILE = 104;

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm + 2 },
  tile: {
    width: TILE,
    height: TILE,
    borderRadius: radius.sm + 2,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  fill: { width: '100%', height: '100%' },
  add: { borderStyle: 'dashed', borderColor: '#3A5143', backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center', gap: 2 },
  plus: { color: colors.accent, fontSize: 22, fontWeight: '700' },
  addText: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  addCount: { color: colors.muted, fontSize: 11.5, fontWeight: '600' },
  pressed: { opacity: 0.6 },
});
