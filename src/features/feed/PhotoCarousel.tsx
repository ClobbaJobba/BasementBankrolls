import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors, radius, space } from '../../ui/theme';

export interface CarouselPhoto {
  key: string;
  url: string;
  /** Whose photo it is (e.g. "@bob"), shown on the photo. */
  label: string | null;
  onLongPress?: () => void;
}

/**
 * Photos side by side; swipe to see the next. Each shows who posted it. `lead` is drawn as
 * the first square slide, ahead of the photos (the session recap card).
 */
export function PhotoCarousel({ photos, lead }: { photos: CarouselPhoto[]; lead?: (size: number) => ReactNode }) {
  // Square photos as wide as the space they're given (measured once laid out).
  const [size, setSize] = useState(0);
  if (photos.length === 0 && !lead) return null;
  return (
    <ScrollView
      horizontal
      pagingEnabled
      showsHorizontalScrollIndicator={false}
      onLayout={(e) => setSize(e.nativeEvent.layout.width)}
      style={styles.strip}
      accessibilityLabel="Photos"
    >
      {lead && size > 0 ? lead(size) : null}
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
  );
}

const styles = StyleSheet.create({
  strip: { alignSelf: 'stretch', marginVertical: space.sm },
  frame: { borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surface },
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
