import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { PaySheet } from '../../features/pay/PaySheet';
import { formatMoney } from '../../lib/money';
import { Button } from '../../ui/Button';
import { SectionTitle } from '../../ui/Card';
import { PickList } from '../../ui/PickList';
import { ScoreBoard } from '../../ui/ScoreBoard';
import { colors, radius, space } from '../../ui/theme';
import type { Holding, SentVia } from './bankChange';

export interface BankCandidate {
  userId: string;
  name: string;
  /** e.g. "Still playing" or "Co-host". */
  detail: string;
  /** They run the session already. */
  isHost?: boolean;
}

/**
 * Handing the bank to someone else: who, how much they need for the chips still out, then
 * paying them. They become the bank once they say the money arrived. Mount it only while it's open.
 */
export function ChangeBankSheet({
  candidates,
  holding,
  unpaidCents,
  started,
  bankName,
  hostOption,
  currency,
  onChange,
  onClose,
}: {
  candidates: BankCandidate[];
  holding: Holding;
  /** Payouts nobody has marked as paid. They're counted as paid, so the bank should do them first. */
  unpaidCents: number;
  /** Someone has bought in, so there's money to move. */
  started: boolean;
  /** Who has the money, when it isn't you: they send it themselves. Null when you're the bank. */
  bankName: string | null;
  /** Whether the new bank can become the host too, and whether to start with that on. Null when you aren't the host. */
  hostOption: { on: boolean } | null;
  currency: string;
  /** Saves it. Resolves to what went wrong, in words, or null once it's saved. */
  onChange(change: { to: string; cents: number; via: SentVia | null; makeHost: boolean }): Promise<string | null>;
  onClose(): void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const [host, setHost] = useState(hostOption?.on ?? false);
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const money = (cents: number, sign = false) => formatMoney(cents, currency, { sign });
  const to = candidates.find((c) => c.userId === picked) ?? candidates[0];
  const send = started && bankName === null && holding.cents > 0;

  const save = (via: SentVia | null) => onChange({ to: to.userId, cents: started ? holding.cents : 0, via, makeHost: host && !to.isHost });

  async function ask() {
    setBusy(true);
    const wrong = await save(null);
    setBusy(false);
    if (wrong === null) onClose();
    else setProblem(wrong);
  }

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <ScrollView style={styles.sheet} contentContainerStyle={styles.content}>
        <Text style={styles.title} accessibilityRole="header">
          Change the bank
        </Text>
        {candidates.length === 0 ? (
          <Text style={styles.note}>Only the host, a co-host or someone still playing can take the bank, and there’s nobody else right now.</Text>
        ) : (
          <>
            <SectionTitle>New bank</SectionTitle>
            <PickList label="New bank" options={candidates.map((c) => ({ value: c.userId, title: c.name, detail: c.detail }))} value={to.userId} onChange={setPicked} />
            {started ? (
              <>
                <SectionTitle>{bankName ? `What ${bankName} sends` : 'What to send'}</SectionTitle>
                <View style={styles.card}>
                  <ScoreBoard
                    rows={[
                      { label: 'Bought in and paid', value: money(holding.inCents) },
                      ...holding.paid.map((p) => ({ label: `${p.name}’s payout`, value: money(-p.cents, true) })),
                      { label: `${to.name} needs`, value: money(holding.cents), tone: 'gold' as const },
                    ]}
                  />
                </View>
                <Text style={styles.note}>That covers the chips still out. Buy-ins on credit are owed to the new bank instead.</Text>
                {unpaidCents > 0 ? (
                  <Text style={styles.warning}>{`${money(unpaidCents)} of payouts isn’t marked as paid. Pay those first, because this counts them as paid.`}</Text>
                ) : null}
              </>
            ) : (
              <Text style={styles.note}>Nobody has bought in yet, so there’s nothing to send.</Text>
            )}
            {hostOption && !to.isHost ? (
              <View style={[styles.card, styles.row]}>
                <View style={styles.flex}>
                  <Text style={styles.name}>{`Make ${to.name} the host too`}</Text>
                  <Text style={styles.note}>Turn this on if you’re leaving.</Text>
                </View>
                <Switch value={host} onValueChange={setHost} accessibilityLabel={`Make ${to.name} the host too`} trackColor={{ true: colors.accent }} />
              </View>
            ) : null}
            {send ? (
              <Button title={`Send ${to.name} ${money(holding.cents)}`} onPress={() => setSending(true)} />
            ) : (
              <Button title={started ? `Ask ${to.name} to take over` : `Make ${to.name} the bank`} busy={busy} onPress={() => void ask()} />
            )}
            {started ? <Text style={styles.note}>{`${bankName ?? 'You'} ${bankName ? 'stays' : 'stay'} the bank until ${to.name} says the money arrived.`}</Text> : null}
          </>
        )}
        {problem ? <Text style={styles.error}>{problem}</Text> : null}
        <Button title="Cancel" variant="secondary" onPress={onClose} />
      </ScrollView>
      {sending ? (
        <PaySheet
          payeeId={to.userId}
          payeeName={to.name}
          title={`Send ${to.name} the bank`}
          cents={holding.cents}
          currency={currency}
          detail="For the chips still on the table"
          others={[
            { key: 'cash', title: 'Cash', detail: 'Hand it over', button: `I gave ${to.name} ${money(holding.cents)}`, onPick: () => save('cash') },
            { key: 'app', title: 'Another payment app', detail: 'Or if you’ve already paid', button: `I sent ${money(holding.cents)}`, onPick: () => save('app') },
          ]}
          after={`${to.name} becomes the bank once they say it arrived.`}
          onPaid={(_method, via) => save(via ?? 'app')}
          onClose={() => setSending(false)}
          onDone={onClose}
        />
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.md, gap: space.md, paddingBottom: space.xl },
  title: { color: colors.text, fontSize: 22, fontWeight: '700', marginTop: space.sm },
  card: { paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 16, fontWeight: '700' },
  note: { color: colors.muted, fontSize: 13.5, lineHeight: 19 },
  warning: { color: colors.accent, fontSize: 14, lineHeight: 20 },
  error: { color: colors.danger, fontSize: 14 },
});
