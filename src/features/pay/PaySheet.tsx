import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Linking, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';

import { getPaymentAccounts } from '../../api/paymentAccounts';
import { formatMoney } from '../../lib/money';
import { payNote, plainAmount, showZelle, venmoLinks } from '../../lib/payLinks';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { SectionTitle } from '../../ui/Card';
import { FormGroup } from '../../ui/FormGroup';
import { PickList, type PickOption } from '../../ui/PickList';
import { Pill } from '../../ui/Pill';
import { colors, space } from '../../ui/theme';

/** The ways that go through another app. */
export type PayVia = 'venmo' | 'zelle';

/** A way to pay that doesn't open anything, like cash. */
export interface OtherWay {
  key: string;
  title: string;
  detail: string;
  /** The button once it's picked. */
  button: string;
  /** Records it. Resolves to what went wrong, null once it's done, or '' to stay on the sheet with nothing changed. */
  onPick(): Promise<string | null>;
}

/**
 * Paying someone. Venmo opens with the person, amount and today's date filled in; for Zelle
 * you copy the details into your bank app; cash is just marked. None of them can tell us the
 * money went through, so the sheet always asks before `onPaid`. Mount it only while it's open.
 */
export function PaySheet({
  payeeId,
  payeeName,
  cents,
  currency,
  detail,
  title = `Pay ${payeeName}`,
  others,
  links = true,
  start,
  after = `${payeeName} confirms it once the money arrives.`,
  onPaid,
  onDone,
  onClose,
}: {
  /** Null for a guest or a deleted account: only cash then. */
  payeeId: string | null;
  payeeName: string;
  cents: number;
  currency: string;
  /** A line under the amount, e.g. what it's for. */
  detail: string;
  title?: string;
  /** What to offer besides Venmo and Zelle. Left out: cash, recorded with onPaid. */
  others?: OtherWay[];
  /** False hides Venmo and Zelle, where payment apps aren't used. */
  links?: boolean;
  /** The `others` key to start on, instead of the first way listed. */
  start?: string;
  /** What happens after saying you paid, or null for nothing. */
  after?: string | null;
  /** Records it, with the app it went through if it was one of ours. Resolves to what went wrong, in words, or null once it's saved. */
  onPaid(method: 'cash' | 'app', via?: PayVia): Promise<string | null>;
  /** Called instead of onClose once it's recorded, when that needs more than closing the sheet. */
  onDone?(): void;
  onClose(): void;
}) {
  const accounts = useAsync(async () => ({ of: payeeId ? await getPaymentAccounts(payeeId) : null }), [payeeId]);
  const [picked, setPicked] = useState<string | null>(null);
  const [step, setStep] = useState<'pick' | 'venmo' | 'zelle'>('pick');
  const [copied, setCopied] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const amount = formatMoney(cents, currency);
  const note = payNote(new Date());
  // Venmo and Zelle only send US dollars.
  const usd = currency === 'USD' && links;
  const venmo = usd ? (accounts.data?.of?.venmo ?? null) : null;
  const zelle = usd ? (accounts.data?.of?.zelle ?? null) : null;
  const rest = others ?? [
    { key: 'cash', title: 'Cash or another way', detail: 'Mark it paid once you’ve handed it over', button: `I paid ${amount}`, onPick: () => onPaid('cash') },
  ];
  const options: PickOption<string>[] = [
    ...(venmo ? [{ value: 'venmo' as const, title: 'Venmo', detail: `@${venmo}` }] : []),
    ...(zelle ? [{ value: 'zelle' as const, title: 'Zelle', detail: 'Copy the details into your bank app' }] : []),
    ...rest.map((o) => ({ value: o.key, title: o.title, detail: o.detail })),
  ];
  const way = picked ?? options.find((o) => o.value === start)?.value ?? options[0]?.value;
  const other = rest.find((o) => o.key === way);

  async function openVenmo() {
    if (!venmo) return;
    setProblem(null);
    const links = venmoLinks(venmo, cents, note);
    try {
      // Rejects when the Venmo app isn't installed.
      await Linking.openURL(links.app).catch(() => Linking.openURL(links.web));
      setStep('venmo');
    } catch {
      setProblem("Couldn't open Venmo.");
    }
  }

  async function record(save: () => Promise<string | null>) {
    setBusy(true);
    setProblem(null);
    const wrong = await save();
    setBusy(false);
    if (wrong === null) (onDone ?? onClose)();
    else if (wrong) setProblem(wrong);
  }

  async function copy(what: string, text: string) {
    try {
      await Clipboard.setStringAsync(text);
      setCopied(what);
    } catch {
      setProblem("Couldn't copy that. Try again.");
    }
  }

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <ScrollView style={styles.sheet} contentContainerStyle={styles.content}>
        <Text style={styles.title} accessibilityRole="header">
          {step === 'venmo' ? 'Did it go through?' : step === 'zelle' ? 'Pay with Zelle' : title}
        </Text>
        <Text style={styles.amount}>{amount}</Text>
        <Text style={styles.detail}>{step === 'venmo' ? `To ${payeeName} on Venmo` : detail}</Text>

        {step === 'pick' && accounts.loading && !accounts.data ? <Text style={styles.detail}>{`Looking up how to pay ${payeeName}…`}</Text> : null}
        {step === 'pick' && !(accounts.loading && !accounts.data) ? (
          <>
            <SectionTitle>Pay with</SectionTitle>
            <PickList label="Pay with" options={options} value={way} onChange={setPicked} />
            {accounts.error ? (
              <View style={styles.again}>
                <Text style={[styles.hint, styles.flex]}>{`Couldn’t check for ${payeeName}’s Venmo or Zelle.`}</Text>
                <Pill title="Try again" onPress={() => void accounts.reload()} />
              </View>
            ) : usd && payeeId && !venmo && !zelle ? (
              <Text style={styles.hint}>{`${payeeName} hasn’t added Venmo or Zelle yet. They can in Edit profile, under Ways to pay you.`}</Text>
            ) : null}
            {way === 'venmo' ? (
              <>
                <Button title={`Pay ${amount} with Venmo`} onPress={() => void openVenmo()} />
                <Text style={styles.hint}>{`Venmo opens with ${payeeName}, ${amount} and “${note}” filled in. Check them, then press Pay there.`}</Text>
              </>
            ) : way === 'zelle' ? (
              <Button title="Show the Zelle details" onPress={() => setStep('zelle')} />
            ) : other ? (
              <Button title={other.button} busy={busy} onPress={() => void record(other.onPick)} />
            ) : null}
          </>
        ) : null}

        {step === 'zelle' && zelle ? (
          <>
            <FormGroup>
              {(
                [
                  ['Send to', showZelle(zelle), zelle],
                  ['Amount', plainAmount(cents), plainAmount(cents)],
                  ['Note', note, note],
                ] as const
              ).map(([label, shown, text]) => (
                <View key={label} style={styles.row}>
                  <View style={styles.flex}>
                    <Text style={styles.hint}>{label}</Text>
                    <Text style={styles.value}>{shown}</Text>
                  </View>
                  <Pill title={copied === label ? 'Copied' : 'Copy'} label={`Copy ${label.toLowerCase()}`} onPress={() => void copy(label, text)} />
                </View>
              ))}
            </FormGroup>
            <Text style={styles.hint}>Open your bank app, find Zelle and paste these in. Then come back here.</Text>
          </>
        ) : null}

        {step !== 'pick' ? (
          <>
            <Button title="Yes, I paid" busy={busy} onPress={() => void record(() => onPaid('app', step))} />
            {step === 'venmo' ? <Button title="Open Venmo again" variant="secondary" onPress={() => void openVenmo()} /> : null}
            <Button title="Pay another way" variant="secondary" onPress={() => setStep('pick')} />
          </>
        ) : null}
        {problem ? <Text style={styles.error}>{problem}</Text> : null}
        {step === 'pick' || !after ? null : <Text style={styles.hint}>{after}</Text>}
        <Button title={step === 'pick' ? 'Cancel' : 'I didn’t pay'} variant="secondary" onPress={onClose} />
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
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm + 2 },
  again: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1, gap: 2 },
  value: { color: colors.text, fontSize: 17, fontWeight: '700' },
  error: { color: colors.danger, fontSize: 14 },
});
