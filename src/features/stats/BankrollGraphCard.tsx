import { useRef, useState, type ComponentRef } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import Svg, { Line } from 'react-native-svg';

import { formatMoney, moneyTone } from '../../lib/money';
import { captureImage, saveToPhotos, sendImage, SHARE_IMAGE } from '../../lib/shareImage';
import { Button } from '../../ui/Button';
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

/** The shared picture's layout, in points. Captured at SHARE_IMAGE pixels (3x), so it stays sharp. */
const SHARE_W = SHARE_IMAGE.width / 3;
const SHARE_H = SHARE_IMAGE.height / 3;
const SHARE_PAD = 24;

/** Waits for the next drawn frame, so a view that just appeared is on screen before it's captured. */
const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/**
 * The graph in the app (title, time frame, lines, legend), with Save to Photos and Send.
 * Sharing draws a separate phone-screen-shaped version off screen and turns it into a
 * 1080x1920 PNG; no link is ever made.
 */
export function BankrollGraphCard({ lines, currency, start, end, title, subtitle }: Props) {
  const shareView = useRef<ComponentRef<typeof View>>(null);
  const [busy, setBusy] = useState<'save' | 'send' | null>(null);

  const run = async (kind: 'save' | 'send') => {
    setBusy(kind);
    try {
      // The share layout is drawn while busy is set; give it two frames to appear.
      await nextFrame();
      await nextFrame();
      const uri = await captureImage(shareView, SHARE_IMAGE);
      if (kind === 'send') {
        await sendImage(uri);
      } else if ((await saveToPhotos(uri)) === 'saved') {
        Alert.alert('Saved to Photos');
      } else {
        Alert.alert('Can’t save to Photos', 'Allow Basement Bankrolls to add photos in the iPhone Settings app, then try again.');
      }
    } catch {
      Alert.alert(kind === 'send' ? 'Couldn’t send the graph' : 'Couldn’t save the graph', 'Please try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.card}>
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
        <BankrollChart lines={lines} currency={currency} start={start} end={end} />
        <Legend lines={lines} currency={currency} />
      </View>
      <View style={styles.buttons}>
        <View style={styles.button}>
          <Button title="Save to Photos" variant="secondary" onPress={() => run('save')} busy={busy === 'save'} disabled={busy !== null} />
        </View>
        <View style={styles.button}>
          <Button title="Send" onPress={() => run('send')} busy={busy === 'send'} disabled={busy !== null} />
        </View>
      </View>
      {busy ? (
        // Drawn off screen only while saving or sending.
        <View ref={shareView} collapsable={false} style={styles.share} pointerEvents="none" testID="share-image">
          <Text style={styles.shareBrand}>BASEMENT BANKROLLS</Text>
          <View style={styles.shareHead}>
            <Text style={styles.shareTitle} numberOfLines={2}>
              {title}
            </Text>
            <Text style={styles.shareSubtitle}>{subtitle}</Text>
          </View>
          <BankrollChart lines={lines} currency={currency} start={start} end={end} width={SHARE_W - SHARE_PAD * 2} height={shareChartHeight(lines.length)} />
          <Legend lines={lines} currency={currency} big={lines.length <= 6} />
        </View>
      ) : null}
    </View>
  );
}

/** The chart gets shorter as the legend grows, so 11 people still fit the 9:16 picture. */
function shareChartHeight(people: number): number {
  return Math.max(200, 340 - people * 12);
}

/** Each person: their line's colour and dash, name, sessions and total. */
function Legend({ lines, currency, big }: { lines: GraphLine[]; currency: string; big?: boolean }) {
  return (
    <View style={[styles.legend, big && styles.legendBig]}>
      {lines.map((l) => (
        <View key={l.id} style={styles.legendRow}>
          <Svg width={22} height={10}>
            <Line x1={1} x2={21} y1={5} y2={5} stroke={l.color} strokeWidth={l.isMe ? 3 : 2.5} strokeDasharray={l.dash} strokeLinecap="round" />
          </Svg>
          <Text style={[styles.legendName, big && styles.legendNameBig]} numberOfLines={1}>
            {l.isMe ? 'You' : l.name}
          </Text>
          <Text style={styles.legendSessions}>
            {l.sessions} {l.sessions === 1 ? 'session' : 'sessions'}
          </Text>
          <Text style={[styles.legendTotal, big && styles.legendNameBig, toneStyle(l.totalCents)]}>
            {formatMoney(l.totalCents, currency, { sign: true })}
          </Text>
        </View>
      ))}
    </View>
  );
}

function toneStyle(cents: number) {
  const tone = moneyTone(cents);
  return tone === 'win' ? styles.win : tone === 'loss' ? styles.loss : undefined;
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
  legend: { gap: space.xs },
  legendBig: { gap: space.sm },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  legendName: { color: colors.text, fontSize: 15, fontWeight: '600', flexShrink: 1 },
  legendNameBig: { fontSize: 16 },
  legendSessions: { color: colors.muted, fontSize: 13, flex: 1 },
  legendTotal: { color: colors.text, fontSize: 15, fontWeight: '700' },
  win: { color: colors.win },
  loss: { color: colors.loss },
  buttons: { flexDirection: 'row', gap: space.sm },
  button: { flex: 1 },
  share: {
    position: 'absolute',
    left: -10000,
    top: 0,
    width: SHARE_W,
    height: SHARE_H,
    padding: SHARE_PAD,
    justifyContent: 'center',
    gap: space.lg,
    backgroundColor: colors.background,
  },
  shareBrand: { color: colors.accent, fontSize: 13, fontWeight: '800', letterSpacing: 2 },
  shareHead: { gap: space.xs },
  shareTitle: { color: colors.text, fontSize: 30, fontWeight: '800' },
  shareSubtitle: { color: colors.muted, fontSize: 15 },
});
