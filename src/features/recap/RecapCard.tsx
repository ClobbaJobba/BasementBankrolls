import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ActionSheetIOS, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { formatMoney } from '../../lib/money';
import { captureImage, saveToPhotos, sendImage, SHARE_IMAGE, SQUARE_IMAGE } from '../../lib/shareImage';
import { IconButton } from '../../ui/IconButton';
import { colors, radius } from '../../ui/theme';
import type { Recap } from './recap';

/** What the card says about the session itself. */
export interface RecapHeader {
  title: string;
  /** e.g. "Friday Crew · Dec 13 · 4h 10m". */
  subtitle: string;
}

/** The card is laid out for this many points across and scaled to whatever it's given. */
const BASE = 360;

/** The shared pictures, in points; captured at 3x so they come out 1080 pixels wide. */
const SHARE_SHAPES = {
  tall: { points: { width: SHARE_IMAGE.width / 3, height: SHARE_IMAGE.height / 3 }, pixels: SHARE_IMAGE },
  square: { points: { width: SQUARE_IMAGE.width / 3, height: SQUARE_IMAGE.height / 3 }, pixels: SQUARE_IMAGE },
} as const;
type Shape = keyof typeof SHARE_SHAPES;

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/**
 * The recap's drawing: brand, session name, the pot, the winners in green, whoever donated
 * most in red, and the biggest swing. Used for the carousel slide and for shared pictures.
 */
export function RecapLayout({
  recap,
  header,
  currency,
  width,
  height,
  tall,
}: {
  recap: Recap;
  header: RecapHeader;
  currency: string;
  width: number;
  height: number;
  /** The 9:16 picture: everything a bit bigger, with more room between. */
  tall?: boolean;
}) {
  const k = (n: number) => (n * width) / BASE;
  const money = (c: number) => formatMoney(c, currency, { sign: true });
  const gap = k(tall ? 28 : 10);
  return (
    <View
      style={[styles.layout, { width, height, padding: k(tall ? 28 : 18), gap, justifyContent: tall ? 'center' : 'space-between' }]}
      testID="recap-card"
    >
      <View style={{ gap: k(4) }}>
        <Text style={[styles.brand, { fontSize: k(11), letterSpacing: k(2) }]}>BASEMENT BANKROLLS · RECAP</Text>
        <Text style={[styles.title, { fontSize: k(tall ? 30 : 22) }]} numberOfLines={tall ? 2 : 1}>
          {header.title}
        </Text>
        <Text style={[styles.muted, { fontSize: k(tall ? 15 : 12) }]} numberOfLines={1}>
          {`${header.subtitle} · ${recap.playerCount} players`}
        </Text>
      </View>

      {recap.potCents !== null ? (
        <View>
          <Text style={[styles.label, { fontSize: k(tall ? 13 : 10), letterSpacing: k(1) }]}>POT</Text>
          <Text style={[styles.pot, { fontSize: k(tall ? 48 : 34) }]}>{formatMoney(recap.potCents, currency)}</Text>
        </View>
      ) : null}

      {recap.even ? (
        <Text style={[styles.title, { fontSize: k(tall ? 26 : 20) }]}>Even night: nobody won or lost.</Text>
      ) : (
        <View style={{ gap: k(tall ? 20 : 8) }}>
          {recap.winners.length > 0 ? (
            <Section label={recap.winners.length === 1 ? 'WINNER' : 'WINNERS'} k={k} tall={tall}>
              {/* The square slide has room for 3; the tall picture lists everyone tied for 3rd. */}
              {(tall ? recap.winners : recap.winners.slice(0, 3)).map((w, i) => (
                <Line key={`${w.name}:${i}`} name={w.name} amount={money(w.resultCents)} color={colors.win} k={k} tall={tall} big={i === 0} />
              ))}
            </Section>
          ) : null}
          {recap.losers.length > 0 ? (
            <Section label="DONATED MOST" k={k} tall={tall}>
              {/* Everyone tied for last lost the same amount, so they share one line. */}
              <Line name={recap.losers.map((l) => l.name).join(' & ')} amount={money(recap.losers[0].resultCents)} color={colors.loss} k={k} tall={tall} />
            </Section>
          ) : null}
          {recap.swing ? (
            <Section label="BIGGEST SWING" k={k} tall={tall}>
              <Text style={[styles.swing, { fontSize: k(tall ? 17 : 13) }]} numberOfLines={2}>
                {`${recap.swing.name}: down ${formatMoney(recap.swing.inCents, currency)} after ${recap.swing.entries} buy-ins, finished ${money(recap.swing.resultCents)}`}
              </Text>
            </Section>
          ) : null}
        </View>
      )}
    </View>
  );
}

function Section({ label, k, tall, children }: { label: string; k: (n: number) => number; tall?: boolean; children: ReactNode }) {
  return (
    <View style={{ gap: k(2) }}>
      <Text style={[styles.label, { fontSize: k(tall ? 13 : 10), letterSpacing: k(1) }]}>{label}</Text>
      {children}
    </View>
  );
}

function Line({
  name,
  amount,
  color,
  k,
  tall,
  big,
}: {
  name: string;
  amount: string;
  color: string;
  k: (n: number) => number;
  tall?: boolean;
  big?: boolean;
}) {
  const size = k((tall ? 20 : 15) + (big ? 3 : 0));
  return (
    <View style={styles.line}>
      <Text style={[styles.name, { fontSize: size }]} numberOfLines={1}>
        {name}
      </Text>
      <Text style={[styles.amount, { fontSize: size, color }]}>{amount}</Text>
    </View>
  );
}

/**
 * Sharing a recap: `open()` shows Send (tall, for stories), Send (square, for group chats)
 * and Save to Photos. `offscreen` must be rendered somewhere on the screen: it draws the
 * picture out of sight only while one is being made.
 */
export function useRecapShare(recap: Recap | null, header: RecapHeader, currency: string) {
  const view = useRef<ComponentRef<typeof View>>(null);
  const [shape, setShape] = useState<Shape | null>(null);

  async function make(nextShape: Shape, save: boolean) {
    setShape(nextShape);
    try {
      await nextFrame();
      await nextFrame();
      const uri = await captureImage(view, SHARE_SHAPES[nextShape].pixels, 'basement-bankrolls-recap');
      if (!save) {
        await sendImage(uri, 'Send recap');
      } else if ((await saveToPhotos(uri)) === 'saved') {
        Alert.alert('Saved to Photos');
      } else {
        Alert.alert('Can’t save to Photos', 'Allow Basement Bankrolls to add photos in the iPhone Settings app, then try again.');
      }
    } catch {
      Alert.alert(save ? 'Couldn’t save the recap' : 'Couldn’t send the recap', 'Please try again.');
    } finally {
      setShape(null);
    }
  }

  const open = () => {
    if (!recap || shape) return;
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Share recap', options: ['Send (tall, for stories)', 'Send (square, for group chats)', 'Save to Photos', 'Cancel'], cancelButtonIndex: 3 },
      (i) => {
        if (i === 0) void make('tall', false);
        else if (i === 1) void make('square', false);
        else if (i === 2) void make('tall', true);
      },
    );
  };

  const points = shape ? SHARE_SHAPES[shape].points : null;
  const offscreen =
    recap && points ? (
      <View ref={view} collapsable={false} style={[styles.offscreen, points]} pointerEvents="none" testID="recap-share-image">
        <RecapLayout recap={recap} header={header} currency={currency} width={points.width} height={points.height} tall={shape === 'tall'} />
      </View>
    ) : null;

  return { open, offscreen, busy: shape !== null };
}

/** The recap as a square carousel slide, with a share button in the corner and long-press to share. */
export function RecapSlide({
  recap,
  header,
  currency,
  size,
  onShare,
}: {
  recap: Recap;
  header: RecapHeader;
  currency: string;
  size: number;
  onShare(): void;
}) {
  return (
    <Pressable onLongPress={onShare} accessibilityLabel={`Recap of ${header.title}`} accessibilityHint="Long press to share">
      <View style={[styles.slide, { width: size, height: size }]}>
        <RecapLayout recap={recap} header={header} currency={currency} width={size} height={size} />
        <View style={styles.shareButton}>
          <IconButton symbol="square.and.arrow.up" fallback="⇪" label="Share recap" onPress={onShare} size={20} />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  layout: { backgroundColor: colors.background },
  slide: { borderRadius: radius.md, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background },
  shareButton: { position: 'absolute', top: 14, right: 14 },
  brand: { color: colors.accent, fontWeight: '800' },
  title: { color: colors.text, fontWeight: '800' },
  muted: { color: colors.muted },
  label: { color: colors.muted, fontWeight: '700' },
  pot: { color: colors.accent, fontWeight: '800', fontVariant: ['tabular-nums'] },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  name: { color: colors.text, fontWeight: '600', flexShrink: 1 },
  amount: { fontWeight: '800', fontVariant: ['tabular-nums'] },
  swing: { color: colors.text },
  offscreen: { position: 'absolute', left: -10000, top: 0 },
});
