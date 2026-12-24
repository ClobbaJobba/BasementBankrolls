import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors, radius, space } from '../../ui/theme';

export interface CarouselPhoto {
  key: string;
  url: string;
  /** Whose photo it is (e.g. "@bob"), shown on the photo. */
  label: string | null;
  onLongPress?: () => void;
}

/** Photos side by side; swipe to see the next, with a dot for each. Each can show who posted it. */
export function PhotoCarousel({ photos, counter }: { photos: CarouselPhoto[]; /** Shows "1 / 5" in the corner. */ counter?: boolean }) {
  // Square photos as wide as the space they're given (measured once laid out).
  const [size, setSize] = useState(0);
  const [page, setPage] = useState(0);
  if (photos.length === 0) return null;
  return (
    <View style={styles.wrap}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onLayout={(e) => setSize(e.nativeEvent.layout.width)}
        style={styles.strip}
        accessibilityLabel="Photos"
        scrollEventThrottle={32}
        onScroll={(e) => size > 0 && setPage(Math.round(e.nativeEvent.contentOffset.x / size))}
      >
        {photos.map((p) => (
          <Pressable
            key={p.key}
            onLongPress={p.onLongPress}
            accessibilityLabel={p.label ? `Photo from ${p.label}` : 'Photo'}
            accessibilityHint={p.onLongPress ? 'Long press for options' : undefined}
          >
            <View style={[styles.frame, { width: size, height: size }]}>
              <Image source={{ uri: p.url }} style={styles.image} contentFit="cover" />
              {p.label ? <Text style={styles.tag}>{p.label}</Text> : null}
            </View>
          </Pressable>
        ))}
      </ScrollView>
      {counter && photos.length > 1 ? <Text style={styles.counter}>{`${Math.min(page, photos.length - 1) + 1} / ${photos.length}`}</Text> : null}
      {photos.length > 1 ? (
        <View style={styles.dots} pointerEvents="none">
          {photos.map((p, i) => (
            <View key={p.key} style={[styles.dot, i === page && styles.dotOn]} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'stretch', marginVertical: space.sm },
  strip: { alignSelf: 'stretch' },
  dots: {
    position: 'absolute',
    bottom: space.sm,
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.45)',
  },
  dotOn: { backgroundColor: '#FFFFFF' },
  frame: {
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  counter: {
    position: 'absolute',
    top: space.sm,
    right: space.sm,
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: space.sm,
    paddingVertical: 3,
    borderRadius: radius.sm,
    overflow: 'hidden',
  },
  image: { width: '100%', height: '100%' },
  tag: {
    position: 'absolute',
    left: space.sm,
    bottom: space.sm,
    color: colors.text,
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
    overflow: 'hidden',
  },
});
