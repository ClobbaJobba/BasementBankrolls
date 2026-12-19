import { useRef, useState, type ComponentRef } from 'react';
import { ActionSheetIOS, Alert, StyleSheet, Text, View } from 'react-native';

import { captureImage, saveToPhotos, sendImage, SHARE_IMAGE, SQUARE_IMAGE } from '../../lib/shareImage';
import { IconButton } from '../../ui/IconButton';
import { colors, radius, space } from '../../ui/theme';
import { BankrollChart } from './BankrollChart';
import type { GraphLine } from './bankrollGraph';

interface Props {
  lines: GraphLine[];
  currency: string;
  start: number;
  end: number;
  /** What the graph is about: the group's name, "You vs Bob, Amy", or your own name. */
  title: string;
  /** e.g. "Past year (since Dec 17, 2025) · Poker". */
  subtitle: string;
}

/** The shared pictures, in points; captured at 3x (1080 pixels wide) so they stay sharp. */
const SHAPES = {
  tall: { points: { width: SHARE_IMAGE.width / 3, height: SHARE_IMAGE.height / 3 }, pixels: SHARE_IMAGE },
  square: { points: { width: SQUARE_IMAGE.width / 3, height: SQUARE_IMAGE.height / 3 }, pixels: SQUARE_IMAGE },
} as const;
type Shape = keyof typeof SHAPES;
const SHARE_PAD = 24;
/** A square picture only has room for a short legend. */
const SQUARE_MAX_LINES = 4;

/** Waits for the next drawn frame, so a view that just appeared is on screen before it's captured. */
const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/**
 * The graph in the app (title, time frame, sparklines), with a share icon in its top right
 * corner like the Overview card: Send tall (1080x1920, for stories), Send square (1080x1080,
 * for group chats, when 4 or fewer people are on it) or Save to Photos. Sharing draws a
 * separate version off screen and turns it into a PNG; no link is ever made.
 */
export function BankrollGraphCard({ lines, currency, start, end, title, subtitle }: Props) {
  const shareView = useRef<ComponentRef<typeof View>>(null);
  const [shape, setShape] = useState<Shape | null>(null);
  const squareOk = lines.length <= SQUARE_MAX_LINES;

  const make = async (next: Shape, save: boolean) => {
    setShape(next);
    try {
      // The share layout is drawn while shape is set; give it two frames to appear.
      await nextFrame();
      await nextFrame();
      const uri = await captureImage(shareView, SHAPES[next].pixels);
      if (!save) {
        await sendImage(uri);
      } else if ((await saveToPhotos(uri)) === 'saved') {
        Alert.alert('Saved to Photos');
      } else {
        Alert.alert('Can’t save to Photos', 'Allow Basement Bankrolls to add photos in the iPhone Settings app, then try again.');
      }
    } catch {
      Alert.alert(save ? 'Couldn’t save the graph' : 'Couldn’t send the graph', 'Please try again.');
    } finally {
      setShape(null);
    }
  };

  const share = () => {
    if (shape) return;
    const options = squareOk
      ? ['Send (tall, for stories)', 'Send (square, for group chats)', 'Save to Photos', 'Cancel']
      : ['Send (tall, for stories)', 'Save to Photos', 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Share graph', options, cancelButtonIndex: options.length - 1 }, (i) => {
      const picked = options[i];
      if (picked === 'Send (tall, for stories)') void make('tall', false);
      else if (picked === 'Send (square, for group chats)') void make('square', false);
      else if (picked === 'Save to Photos') void make('tall', true);
    });
  };

  const points = shape ? SHAPES[shape].points : null;
  const tall = shape === 'tall';
  return (
    <View style={styles.wrap}>
      <View style={styles.card}>
        <View style={styles.head}>
          <View style={styles.headText}>
            <Text style={styles.title} numberOfLines={2}>
              {title}
            </Text>
            <Text style={styles.subtitle}>{subtitle}</Text>
          </View>
          <IconButton symbol="square.and.arrow.up" fallback="⇪" label="Share graph" onPress={share} size={20} tint={colors.muted} />
        </View>
        <BankrollChart lines={lines} currency={currency} start={start} end={end} />
      </View>
      {points ? (
        // Drawn off screen only while saving or sending.
        <View ref={shareView} collapsable={false} style={[styles.share, points, !tall && styles.shareSquare]} pointerEvents="none" testID="share-image">
          <Text style={styles.shareBrand}>BASEMENT BANKROLLS</Text>
          <View style={styles.shareHead}>
            <Text style={[styles.shareTitle, !tall && styles.shareTitleSquare]} numberOfLines={tall ? 2 : 1}>
              {title}
            </Text>
            <Text style={styles.shareSubtitle}>{subtitle}</Text>
          </View>
          <BankrollChart
            lines={lines}
            currency={currency}
            start={start}
            end={end}
            width={points.width - SHARE_PAD * 2}
            size={tall ? 'tall' : 'square'}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: space.md,
    gap: space.sm,
  },
  title: { color: colors.text, fontSize: 18, fontWeight: '800' },
  subtitle: { color: colors.muted, fontSize: 14 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  headText: { flex: 1, gap: space.xs },
  share: {
    position: 'absolute',
    left: -10000,
    top: 0,
    padding: SHARE_PAD,
    justifyContent: 'center',
    gap: space.lg,
    backgroundColor: colors.background,
  },
  shareSquare: { gap: space.sm, paddingVertical: space.md },
  shareTitleSquare: { fontSize: 22 },
  shareBrand: { color: colors.accent, fontSize: 13, fontWeight: '800', letterSpacing: 2 },
  shareHead: { gap: space.xs },
  shareTitle: { color: colors.text, fontSize: 30, fontWeight: '800' },
  shareSubtitle: { color: colors.muted, fontSize: 15 },
});
