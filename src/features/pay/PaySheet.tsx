import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text } from 'react-native';

import { formatMoney } from '../../lib/money';
import { Button } from '../../ui/Button';
import { colors, space } from '../../ui/theme';

/**
 * Saying money changed hands. People pay each other however they like, outside the app, and it
 * doesn't ask how (Lucas, 2027-01-01). It never opens or links to a payment app either (Lucas,
 * 2026-12-31: Venmo's rules don't allow gambling, and Apple could take the links for it).
 * Mount it only while it's open.
 */
export function PaySheet({
  title,
  cents,
  currency,
  detail,
  button,
  onPaid,
  other = null,
  after = null,
  onDone,
  onClose,
}: {
  title: string;
  cents: number;
  currency: string;
  /** A line under the amount, e.g. what it's for. */
  detail: string;
  /** Left out: "I paid $20.00". */
  button?: string;
  /** Records it. Resolves to what went wrong, null once it's done, or '' to stay on the sheet with nothing changed. */
  onPaid(): Promise<string | null>;
  /** Something to do instead of paying, e.g. buying in on credit. */
  other?: { button: string; detail?: string; onPick(): Promise<string | null> } | null;
  /** What happens once it's recorded, or null for nothing. */
  after?: string | null;
  /** Called instead of onClose once it's recorded, when that needs more than closing the sheet. */
  onDone?(): void;
  onClose(): void;
}) {
  const [busy, setBusy] = useState<'paid' | 'other' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function record(which: 'paid' | 'other', save: () => Promise<string | null>) {
    if (busy) return;
    setBusy(which);
    setProblem(null);
    const wrong = await save();
    setBusy(null);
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
        <Button title={button ?? `I paid ${formatMoney(cents, currency)}`} busy={busy === 'paid'} disabled={busy !== null} onPress={() => void record('paid', onPaid)} />
        {after ? <Text style={styles.hint}>{after}</Text> : null}
        {other ? (
          <>
            <Button title={other.button} variant="secondary" busy={busy === 'other'} disabled={busy !== null} onPress={() => void record('other', other.onPick)} />
            {other.detail ? <Text style={styles.hint}>{other.detail}</Text> : null}
          </>
        ) : null}
        {problem ? <Text style={styles.error}>{problem}</Text> : null}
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
