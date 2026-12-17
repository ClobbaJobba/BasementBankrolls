import { useState } from 'react';
import { ActionSheetIOS, Alert, StyleSheet, Text, View } from 'react-native';

import {
  addSharedChipStack,
  deleteChipStack,
  dismissChipStackShare,
  listChipStacks,
  listChipStackShares,
  saveChipStack,
  shareChipStack,
  type ChipStack,
  type ChipStackShare,
} from '../../api/chipStacks';
import { CHIP_COLORS, chipColor, MAX_CHIP_COUNT, standardStackCents, type PokerChip } from '../../games/poker_cash/chips';
import { parseMoney } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Card, Row, SectionTitle } from '../../ui/Card';
import { CreatedByTag } from '../../ui/CreatedByTag';
import { Screen } from '../../ui/Screen';
import { TextField } from '../../ui/TextField';
import { colors, space } from '../../ui/theme';
import { chipRowsFrom, chipsFromRows, type ChipFormRow } from '../presets/presetForm';
import { ShareWithFriends } from '../people/ShareWithFriends';
import { ChipRowsEditor } from './ChipRowsEditor';

interface ToolRow {
  color: string;
  value: string;
  count: string;
}

const STARTING_ROWS: ToolRow[] = [
  { color: 'white', value: '0.25', count: '' },
  { color: 'red', value: '1.00', count: '' },
  { color: 'blue', value: '5.00', count: '' },
  { color: 'green', value: '25.00', count: '' },
  { color: 'black', value: '100.00', count: '' },
];

/** The tool isn't tied to a group, so amounts show without a currency, e.g. "1,250.50". */
export function formatAmount(cents: number): string {
  return new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100);
}

/** What one row is worth in cents, or 0 while its boxes can't be read. */
export function rowCents(row: Pick<ToolRow, 'value' | 'count'>): number {
  const value = parseMoney(row.value);
  const text = row.count.trim();
  const n = /^\d+$/.test(text) ? Math.min(Number(text), MAX_CHIP_COUNT) : 0;
  return value.ok ? value.cents * n : 0;
}

/** A saved stack in one line, e.g. "White 0.10 · Black 0.20", and what its standard stack is worth. */
export function describeStack(chips: PokerChip[]): string {
  const values = chips.map((c) => `${chipColor(c.color).label} ${formatAmount(c.valueCents)}`).join(' · ');
  const stack = standardStackCents(chips);
  return stack === undefined ? values : `${values}\nStandard stack ${formatAmount(stack)}`;
}

/**
 * Chip tool (route /chip-tool, from the side menu). Your saved chip stacks, which you can
 * pick when starting a session or on a preset (everyone starts with a $20 buy-in stack),
 * and a quick counter for any table: set what each colour is worth, count a stack, and see
 * what it adds up to.
 */
export function ChipToolScreen() {
  const stacks = useAsync(async () => {
    const [mine, shares] = await Promise.all([listChipStacks(), listChipStackShares()]);
    return { mine, shares };
  }, []);
  // null = the tool; 'new' = a blank stack form; otherwise the stack being edited.
  const [editing, setEditing] = useState<ChipStack | 'new' | null>(null);
  const [sharing, setSharing] = useState<ChipStack | null>(null);
  const [rows, setRows] = useState<ToolRow[]>(STARTING_ROWS);
  // Bumped by Clear counts, so the count boxes are rebuilt empty.
  const [round, setRound] = useState(0);
  const total = rows.reduce((sum, r) => sum + rowCents(r), 0);
  const setRow = (index: number, patch: Partial<ToolRow>) =>
    setRows((rs) => rs.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  const free = CHIP_COLORS.find((c) => !rows.some((r) => r.color === c.key));
  const saved = stacks.data?.mine ?? [];
  const shares = stacks.data?.shares ?? [];

  if (sharing) {
    return (
      <ShareWithFriends
        title={`Share ${sharing.name}`}
        intro="Friends you pick can add this chip stack to their own stacks. It shows who created it."
        sentText={`${sharing.name} is waiting in their chip tool for them to add.`}
        onSend={(ids) => shareChipStack(sharing.id, ids)}
        onDone={() => setSharing(null)}
      />
    );
  }

  if (editing) {
    return (
      <ChipStackForm
        key={editing === 'new' ? 'new' : editing.id}
        stack={editing === 'new' ? null : editing}
        onShare={editing === 'new' ? undefined : () => setSharing(editing)}
        onDone={async () => {
          setEditing(null);
          await stacks.reload();
        }}
      />
    );
  }

  function countWithSaved() {
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Count with a saved stack', options: [...saved.map((s) => s.name), 'Cancel'], cancelButtonIndex: saved.length },
      (i) => {
        if (i < saved.length) {
          setRows(saved[i].chips.map((c) => ({ color: c.color, value: (c.valueCents / 100).toFixed(2), count: '' })));
          setRound((n) => n + 1);
        }
      },
    );
  }

  async function answerShare(share: ChipStackShare, add: boolean) {
    try {
      if (add) await addSharedChipStack(share.id);
      else await dismissChipStackShare(share.id);
      await stacks.reload();
    } catch {
      Alert.alert(add ? "Couldn't add the stack" : "Couldn't dismiss the stack", 'Check your connection and try again.');
    }
  }

  return (
    <Screen scroll>
      {shares.length > 0 ? <SectionTitle>Shared with you</SectionTitle> : null}
      {shares.map((share) => (
        <Card key={share.id}>
          <Row left={share.stack.name} sub={describeStack(share.stack.chips)} />
          <CreatedByTag name={share.stack.createdByName} />
          <Text style={styles.muted}>{`Sent by ${share.fromName}`}</Text>
          <View style={styles.fields}>
            <View style={styles.field}>
              <Button title="Add" onPress={() => void answerShare(share, true)} />
            </View>
            <View style={styles.field}>
              <Button title="Dismiss" variant="secondary" onPress={() => void answerShare(share, false)} />
            </View>
          </View>
        </Card>
      ))}
      <SectionTitle>Saved stacks</SectionTitle>
      <Text style={styles.muted}>Pick one of these when you start a session, and everyone buys in with that stack.</Text>
      {saved.map((st) => (
        <Card key={st.id} onPress={() => setEditing(st)} label={`Edit ${st.name}`}>
          <Row left={st.name} sub={describeStack(st.chips)} right="›" />
          <CreatedByTag name={st.createdByName} />
        </Card>
      ))}
      <Button title="Save a new stack" variant="secondary" onPress={() => setEditing('new')} />
      <SectionTitle>Count a stack</SectionTitle>
      {saved.length > 0 ? <Button title="Count with a saved stack" variant="secondary" onPress={countWithSaved} /> : null}
      <Card>
        <Text style={styles.totalLabel}>Stack total</Text>
        <Text style={styles.total} accessibilityLiveRegion="polite" accessibilityLabel={`Stack total ${formatAmount(total)}`}>
          {formatAmount(total)}
        </Text>
      </Card>
      <Text style={styles.muted}>
        Count a stack with any chip values.
      </Text>
      {rows.map((row, index) => {
        const c = chipColor(row.color);
        return (
          <Card key={row.color}>
            <View style={styles.header}>
              <View style={[styles.swatch, { backgroundColor: c.hex }]} />
              <Text style={styles.name}>{c.label}</Text>
              <Text style={styles.sub}>{formatAmount(rowCents(row))}</Text>
            </View>
            <View style={styles.fields}>
              <View style={styles.field}>
                <TextField
                  label={`${c.label} value`}
                  value={row.value}
                  onChangeText={(t) => setRow(index, { value: t })}
                  keyboardType="decimal-pad"
                />
              </View>
              <View style={styles.field}>
                <TextField
                  key={round}
                  label={`${c.label} count`}
                  value={row.count}
                  onChangeText={(t) => setRow(index, { count: t })}
                  keyboardType="number-pad"
                  placeholder="0"
                />
              </View>
            </View>
          </Card>
        );
      })}
      {free ? (
        <Button
          title="Add a colour"
          variant="secondary"
          onPress={() => setRows((rs) => [...rs, { color: free.key, value: '', count: '' }])}
        />
      ) : null}
      <Button
        title="Clear counts"
        variant="secondary"
        onPress={() => {
          setRows((rs) => rs.map((r) => ({ ...r, count: '' })));
          setRound((n) => n + 1);
        }}
      />
    </Screen>
  );
}

const stackErrorText = { chip_value: 'Give this chip a value above zero.', chip_count: 'Use a whole number of chips (up to 10,000).' };

function ChipStackForm({ stack, onShare, onDone }: { stack: ChipStack | null; onShare?: () => void; onDone(): Promise<void> }) {
  const [name, setName] = useState(stack?.name ?? '');
  const [rows, setRows] = useState<ChipFormRow[]>(() =>
    stack ? chipRowsFrom({ chips: stack.chips }) : [{ color: 'white', value: '', standard: '' }],
  );
  const [problem, setProblem] = useState<{ field: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const parsed = chipsFromRows(rows);
  const stackCents = parsed.ok ? standardStackCents(parsed.chips) : undefined;

  async function save() {
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 40) {
      setProblem({ field: 'name', text: 'Give the stack a name (up to 40 characters).' });
      return;
    }
    if (rows.length === 0) {
      setProblem({ field: 'rows', text: 'Add at least one chip colour.' });
      return;
    }
    const chips = chipsFromRows(rows);
    if (!chips.ok) {
      setProblem({ field: `chip:${chips.index}`, text: stackErrorText[chips.error] });
      return;
    }
    setProblem(null);
    setBusy(true);
    try {
      await saveChipStack(stack?.id ?? null, trimmed, chips.chips);
      await onDone();
    } catch {
      Alert.alert("Couldn't save the stack", 'Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  function remove() {
    if (!stack) return;
    Alert.alert(`Delete ${stack.name}?`, 'Sessions and presets that use these chips keep them.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteChipStack(stack.id);
            await onDone();
          } catch {
            Alert.alert("Couldn't delete the stack", 'Check your connection and try again.');
          }
        },
      },
    ]);
  }

  return (
    <Screen scroll>
      {stack ? <CreatedByTag name={stack.createdByName} /> : null}
      <TextField label="Stack name" value={name} onChangeText={setName} placeholder="$20 buy-in" error={problem?.field === 'name' ? problem.text : null} />
      <Text style={styles.muted}>
        {stackCents === undefined
          ? 'Set what each colour is worth, and how many of each a standard buy-in gets.'
          : `Standard stack: ${formatAmount(stackCents)}`}
      </Text>
      <ChipRowsEditor rows={rows} onChange={setRows} errorFor={(i) => (problem?.field === `chip:${i}` ? problem.text : null)} />
      {problem?.field === 'rows' ? <Text style={styles.error}>{problem.text}</Text> : null}
      <Button title="Save stack" onPress={save} busy={busy} />
      {onShare ? <Button title="Share with friends" variant="secondary" onPress={onShare} /> : null}
      {stack ? <Button title="Delete stack" variant="danger" onPress={remove} /> : null}
      <Button title="Cancel" variant="secondary" onPress={() => void onDone()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  error: { color: colors.danger, fontSize: 14 },
  totalLabel: { color: colors.muted, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  total: { color: colors.accent, fontSize: 34, fontWeight: '800', textAlign: 'center', fontVariant: ['tabular-nums'] },
  muted: { color: colors.muted },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  swatch: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: colors.border },
  name: { color: colors.text, fontSize: 17, fontWeight: '700', flex: 1 },
  sub: { color: colors.muted, fontSize: 15, fontVariant: ['tabular-nums'] },
  fields: { flexDirection: 'row', gap: space.sm },
  field: { flex: 1 },
});
