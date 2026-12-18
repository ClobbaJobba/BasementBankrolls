import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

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
import { chipColor, standardStackCents, type PokerChip } from '../../games/poker_cash/chips';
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

/** The tool isn't tied to a group, so amounts show without a currency, e.g. "1,250.50". */
export function formatAmount(cents: number): string {
  return new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100);
}

/** A saved stack in one line, e.g. "White 0.10 · Black 0.20", and what its standard stack is worth. */
export function describeStack(chips: PokerChip[]): string {
  const values = chips.map((c) => `${chipColor(c.color).label} ${formatAmount(c.valueCents)}`).join(' · ');
  const stack = standardStackCents(chips);
  return stack === undefined ? values : `${values}\nStandard stack ${formatAmount(stack)}`;
}

/**
 * Chip Denominations (route /chip-tool, from the side menu): your saved chip stacks, which
 * you can pick when starting a session or on a preset (everyone starts with a $20 buy-in
 * stack), and stacks friends shared with you. Counting chips happens when cashing out.
 */
export function ChipToolScreen() {
  const stacks = useAsync(async () => {
    const [mine, shares] = await Promise.all([listChipStacks(), listChipStackShares()]);
    return { mine, shares };
  }, []);
  // null = the tool; 'new' = a blank stack form; otherwise the stack being edited.
  const [editing, setEditing] = useState<ChipStack | 'new' | null>(null);
  const [sharing, setSharing] = useState<ChipStack | null>(null);
  const saved = stacks.data?.mine ?? [];
  const shares = stacks.data?.shares ?? [];

  if (sharing) {
    return (
      <ShareWithFriends
        title={`Share ${sharing.name}`}
        intro="Friends you pick can add this chip stack to their own stacks. It shows who created it."
        sentText={`${sharing.name} is waiting in their Chip Denominations for them to add.`}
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
    </Screen>
  );
}

const stackErrorText = { chip_value: 'Give this chip a value above zero.', chip_count: 'Use a whole number of chips (up to 10,000).' };

function ChipStackForm({ stack, onShare, onDone }: { stack: ChipStack | null; onShare?: () => void; onDone(): Promise<void> }) {
  const [name, setName] = useState(stack?.name ?? '');
  const [rows, setRows] = useState<ChipFormRow[]>(() =>
    stack ? chipRowsFrom({ chips: stack.chips }) : [],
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
  muted: { color: colors.muted },
  fields: { flexDirection: 'row', gap: space.sm },
  field: { flex: 1 },
});
