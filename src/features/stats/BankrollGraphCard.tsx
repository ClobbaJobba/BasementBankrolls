import { useRef, useState, type ComponentRef } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import Svg, { Line } from 'react-native-svg';

import { formatMoney, moneyTone } from '../../lib/money';
import { captureImage, saveToPhotos, sendImage } from '../../lib/shareImage';
import { Button } from '../../ui/Button';
import { colors, radius, space } from '../../ui/theme';
import { BankrollChart } from './BankrollChart';
import type { GraphLine } from './bankrollGraph';

interface Props {
  lines: GraphLine[];
  currency: string;
  start: number;
  end: number;
  /** e.g. "Past year · All". */
  subtitle: string;
}

/**
 * The graph as it appears in the app and in a shared picture: title, time frame and filter,
 * the lines, and a legend with each person's total. Save to Photos and Send turn exactly
 * this card into a PNG; no link is ever made.
 */
export function BankrollGraphCard({ lines, currency, start, end, subtitle }: Props) {
  const card = useRef<ComponentRef<typeof View>>(null);
  const [busy, setBusy] = useState<'save' | 'send' | null>(null);

  const run = async (kind: 'save' | 'send') => {
    setBusy(kind);
    try {
      const uri = await captureImage(card);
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
      <View ref={card} collapsable={false} style={styles.card}>
        <Text style={styles.title}>Bankroll</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
        <BankrollChart lines={lines} currency={currency} start={start} end={end} />
        <View style={styles.legend}>
          {lines.map((l) => (
            <View key={l.id} style={styles.legendRow}>
              <Svg width={22} height={10}>
                <Line x1={1} x2={21} y1={5} y2={5} stroke={l.color} strokeWidth={l.isMe ? 3 : 2.5} strokeDasharray={l.dash} strokeLinecap="round" />
              </Svg>
              <Text style={styles.legendName} numberOfLines={1}>
                {l.isMe ? 'You' : l.name}
              </Text>
              <Text style={styles.legendSessions}>
                {l.sessions} {l.sessions === 1 ? 'session' : 'sessions'}
              </Text>
              <Text style={[styles.legendTotal, toneStyle(l.totalCents)]}>{formatMoney(l.totalCents, currency, { sign: true })}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.brand}>Basement Bankrolls</Text>
      </View>
      <View style={styles.buttons}>
        <View style={styles.button}>
          <Button title="Save to Photos" variant="secondary" onPress={() => run('save')} busy={busy === 'save'} disabled={busy !== null} />
        </View>
        <View style={styles.button}>
          <Button title="Send" onPress={() => run('send')} busy={busy === 'send'} disabled={busy !== null} />
        </View>
      </View>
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
  title: { color: colors.text, fontSize: 20, fontWeight: '800' },
  subtitle: { color: colors.muted, fontSize: 14 },
  legend: { gap: space.xs },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  legendName: { color: colors.text, fontSize: 15, fontWeight: '600', flexShrink: 1 },
  legendSessions: { color: colors.muted, fontSize: 13, flex: 1 },
  legendTotal: { color: colors.text, fontSize: 15, fontWeight: '700' },
  win: { color: colors.win },
  loss: { color: colors.loss },
  brand: { color: colors.muted, fontSize: 12, textAlign: 'right' },
  buttons: { flexDirection: 'row', gap: space.sm },
  button: { flex: 1 },
});
