import { useEffect, useState } from 'react';
import { Animated, StyleSheet, View, type DimensionValue } from 'react-native';

import { colors, radius, space } from './theme';

/** One grey placeholder shape that gently pulses while the real thing loads. */
export function SkeletonBlock({ width, height, round }: { width: DimensionValue; height: number; round?: boolean }) {
  const [pulse] = useState(() => new Animated.Value(0.45));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.45, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return <Animated.View style={[styles.block, { width, height, opacity: pulse }, round && { borderRadius: height / 2 }]} />;
}

/** A card-shaped placeholder: a few lines and a wide block, the size of a Stats card. */
export function SkeletonCard({ lines = 3, block = 44 }: { lines?: number; block?: number }) {
  return (
    <View style={styles.card} accessible accessibilityLabel="Loading">
      <View style={styles.row}>
        <SkeletonBlock width={40} height={40} round />
        <View style={styles.lines}>
          <SkeletonBlock width="55%" height={14} />
          <SkeletonBlock width="35%" height={12} />
        </View>
      </View>
      <SkeletonBlock width="60%" height={38} />
      <SkeletonBlock width="100%" height={block} />
      {Array.from({ length: lines }, (_, i) => (
        <SkeletonBlock key={i} width="100%" height={16} />
      ))}
    </View>
  );
}

/** A placeholder the shape of a feed post: picture and name, a title, three numbers and a box. */
export function SkeletonPost() {
  return (
    <View style={styles.card} accessible accessibilityLabel="Loading">
      <View style={styles.row}>
        <SkeletonBlock width={44} height={44} round />
        <View style={styles.lines}>
          <SkeletonBlock width="55%" height={14} />
          <SkeletonBlock width="35%" height={12} />
        </View>
      </View>
      <SkeletonBlock width="65%" height={22} />
      <View style={styles.row}>
        <SkeletonBlock width="28%" height={30} />
        <SkeletonBlock width="28%" height={30} />
        <SkeletonBlock width="28%" height={30} />
      </View>
      <SkeletonBlock width="100%" height={72} />
    </View>
  );
}

const styles = StyleSheet.create({
  block: { backgroundColor: colors.border, borderRadius: radius.sm },
  card: {
    padding: space.md,
    gap: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 4 },
  lines: { flex: 1, gap: space.xs + 2 },
});
