import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text } from 'react-native';

import { formatMoney } from '../../lib/money';
import { Button } from '../../ui/Button';
import { SectionTitle } from '../../ui/Card';
import { PickList } from '../../ui/PickList';
import { colors, space } from '../../ui/theme';

/** One way the money can go, and what saying so records. */
export interface PayWay {
  key: string;
  title: string;
  detail: string;
  /** The button once it's picked. */
  button: string;
  /** Records it. Resolves to what went wrong, null once it's done, or '' to stay on the sheet with nothing changed. */
  onPick(): Promise<string | null>;
}

/** The two ways to say you paid someone back: by app, or in cash. */
export function paidWays(cents: number, currency: string, onPaid: (method: 'cash' | 'app') => Promise<string | null>): PayWay[] {
  const button = `I paid ${formatMoney(cents, currency)}`;
  return [
    { key: 'app', title: 'Payment app', detail: 'Once you’ve sent it yourself', button, onPick: () => onPaid('app') },
    { key: 'cash', title: 'Cash or another way', detail: 'Once you’ve handed it over', button, onPick: () => onPaid('cash') },
  ];
}

/**
 * Recording money that changed hands: how much, and which way it went. People pay each other
 * outside the app; this never opens or links to a payment app (Lucas, 2026-12-31: Venmo's rules
 * don't allow gambling, and Apple could take the links for it). Mount it only while it's open.
 */
export function PaySheet({
  title,
  cents,
  currency,
  detail,
  ways,
  start,
  after = null,
  onDone,
  onClose,
}: {
  title: string;
  cents: number;
  currency: string;
  /** A line under the amount, e.g. what it's for. */
  detail: string;
  ways: PayWay[];
  /** The key to start on, instead of the first way listed. */
  start?: string;
  /** What happens once it's recorded, or null for nothing. */
  after?: string | null;
  /** Called instead of onClose once it's recorded, when that needs more than closing the sheet. */
  onDone?(): void;
  onClose(): void;
}) {
  const [picked, setPicked] = useState(start);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const way = ways.find((w) => w.key === picked) ?? ways[0];

  async function record() {
    setBusy(true);
    setProblem(null);
    const wrong = await way.onPick();
    setBusy(false);
    if (wrong === null) (onDone ?? onClose)();
    else if (wrong) setProblem(wrong);
  }

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <ScrollView style={styles.sheet} contentContainerStyle={styles.content}>
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        <Text style={styles.amount}>{formatMoney(cents, currency)}</Text>
        <Text style={styles.detail}>{detail}</Text>
        <SectionTitle>How</SectionTitle>
        <PickList label="How" options={ways.map((w) => ({ value: w.key, title: w.title, detail: w.detail }))} value={way.key} onChange={setPicked} />
        <Button title={way.button} busy={busy} onPress={() => void record()} />
        {problem ? <Text style={styles.error}>{problem}</Text> : null}
        {after ? <Text style={styles.hint}>{after}</Text> : null}
        <Button title="Cancel" variant="secondary" onPress={onClose} />
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.md, gap: space.md, paddingBottom: space.xl },
  title: { color: colors.text, fontSize: 22, fontWeight: '700', marginTop: space.sm, textAlign: 'center' },
  amount: { color: colors.text, fontSize: 48, fontWeight: '800', fontVariant: ['tabular-nums'], textAlign: 'center' },
  detail: { color: colors.muted, fontSize: 15, textAlign: 'center' },
  hint: { color: colors.muted, fontSize: 13.5, lineHeight: 19 },
  error: { color: colors.danger, fontSize: 14 },
});
