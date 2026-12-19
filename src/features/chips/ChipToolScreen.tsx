import { Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  addSharedChipStack,
  deleteChipStack,
  dismissChipStackShare,
  listChipStacks,
  listChipStackShares,
  saveChipStack,
  saveGroupChipStack,
  shareChipStack,
  type ChipStack,
  type ChipStackShare,
} from '../../api/chipStacks';
import { toApiError } from '../../api/rpc';
import { standardStackCents, type PokerChip } from '../../games/poker_cash/chips';
import { ChipStackView } from '../../games/poker_cash/ChipStackView';
import { useAsync } from '../../lib/useAsync';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Card, SectionTitle } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import { FormGroup } from '../../ui/FormGroup';
import { HeaderAddButton } from '../../ui/HeaderAddButton';
import { HeaderTextButton } from '../../ui/HeaderTextButton';
import { IconButton } from '../../ui/IconButton';
import { Screen } from '../../ui/Screen';
import { ShareInbox } from '../../ui/ShareInbox';
import { SkeletonCard } from '../../ui/Skeleton';
import { ErrorView } from '../../ui/StateViews';
import { TextField } from '../../ui/TextField';
import { colors, radius, space } from '../../ui/theme';
import { chipRowsFrom, chipsFromRows, type ChipFormRow } from './chipForm';
import { ShareWithFriends } from '../people/ShareWithFriends';
import { ChipRowsEditor } from './ChipRowsEditor';

/** The tool isn't tied to a group, so amounts show without a currency, e.g. "1,250.50". */
export function formatAmount(cents: number): string {
  return new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100);
}

/** A stack's badge: what its standard buy-in is worth, or that it only sets chip values. */
export function stackBadge(chips: PokerChip[]): string {
  const stack = standardStackCents(chips);
  return stack === undefined ? 'Values only' : `Standard ${formatAmount(stack)}`;
}

const colourCount = (chips: PokerChip[]) => `${chips.length} ${chips.length === 1 ? 'colour' : 'colours'}`;

/** One saved stack: name with its standard-stack badge, a share icon, and its chips on a dark strip. */
function StackCard({ stack, onEdit, onShare }: { stack: ChipStack; onEdit(): void; onShare(): void }) {
  return (
    <Card onPress={onEdit} label={`Edit ${stack.name}`}>
      <View style={styles.head}>
        <View style={styles.flex}>
          <View style={styles.nameLine}>
            <Text style={styles.name} numberOfLines={1}>
              {stack.name}
            </Text>
            <Badge title={stackBadge(stack.chips)} tone={standardStackCents(stack.chips) === undefined ? 'muted' : 'gold'} />
          </View>
          <Text style={styles.detail}>
            {stack.createdByName ? `${colourCount(stack.chips)} · created by ${stack.createdByName}` : colourCount(stack.chips)}
          </Text>
        </View>
        <IconButton symbol="square.and.arrow.up" fallback="⇪" label={`Share ${stack.name}`} onPress={onShare} size={20} tint={colors.muted} />
      </View>
      <View style={styles.strip}>
        <ChipStackView chips={stack.chips} spread />
      </View>
    </Card>
  );
}

/**
 * Chip Denominations (route /chip-tool, from the side menu): your saved chip stacks, which
 * you can pick when starting a session or on a preset (everyone starts with a $20 buy-in
 * stack), and stacks friends shared with you. The gold + saves a new stack; each card shows
 * its chips as real chips with the standard count, and the corner icon shares it. Counting
 * chips happens when cashing out.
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
      <>
        <Stack.Screen options={{ headerLeft: undefined, headerRight: () => null }} />
        <ShareWithFriends
          title={`Share ${sharing.name}`}
          intro="Friends you pick can add this chip stack to their own stacks. It shows who created it."
          sentText={`${sharing.name} is waiting in their Chip Denominations for them to add.`}
          onSend={(ids) => shareChipStack(sharing.id, ids)}
          onDone={() => setSharing(null)}
        />
      </>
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

  const header = (
    <Stack.Screen
      options={{ title: 'Chip Denominations', headerLeft: undefined, headerRight: () => <HeaderAddButton label="Save a new stack" onPress={() => setEditing('new')} /> }}
    />
  );

  if (stacks.loading && !stacks.data) {
    return (
      <Screen scroll>
        {header}
        <SkeletonCard lines={0} block={70} />
        <SkeletonCard lines={0} block={70} />
      </Screen>
    );
  }
  if (!stacks.data) return <ErrorView onRetry={stacks.reload} />;

  return (
    <Screen scroll>
      {header}
      {shares.length > 0 ? (
        <ShareInbox
          items={shares.map((sh) => ({
            id: sh.id,
            name: sh.stack.name,
            fromName: sh.fromName,
            createdByName: sh.stack.createdByName,
            detail: stackBadge(sh.stack.chips),
            extra: <ChipStackView chips={sh.stack.chips} />,
            onAdd: () => void answerShare(sh, true),
            onDismiss: () => void answerShare(sh, false),
          }))}
        />
      ) : null}
      {saved.length > 0 ? (
        <>
          <View style={styles.sectionLine}>
            <SectionTitle>{`Saved stacks · ${saved.length}`}</SectionTitle>
            <Text style={styles.detail}>Tap to edit</Text>
          </View>
          <Text style={styles.muted}>Pick one when you start a session, and everyone buys in with it.</Text>
        </>
      ) : (
        <EmptyState
          emoji="🪙"
          title="No chip stacks yet"
          text="Save what each colour is worth and how many make a buy-in. Pick the stack when you start a session, and everyone buys in with it."
          action={{ title: 'Save a new stack', onPress: () => setEditing('new') }}
        />
      )}
      {saved.map((st) => (
        <StackCard key={st.id} stack={st} onEdit={() => setEditing(st)} onShare={() => setSharing(st)} />
      ))}
    </Screen>
  );
}

const stackErrorText = { chip_value: 'Give this chip a value above zero.', chip_count: 'Use a whole number of chips (up to 10,000).' };

/** Save or edit a chip stack. With groupId, it's one of that group's stacks. */
export function ChipStackForm({
  stack,
  groupId,
  onShare,
  onDone,
}: {
  stack: ChipStack | null;
  /** The group whose stack this is (or gets added to), instead of yours. */
  groupId?: string;
  onShare?: () => void;
  onDone(): Promise<void>;
}) {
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
      if (groupId) await saveGroupChipStack(groupId, stack?.id ?? null, trimmed, chips.chips);
      else await saveChipStack(stack?.id ?? null, trimmed, chips.chips);
      await onDone();
    } catch {
      Alert.alert("Couldn't save the stack", 'Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  function remove() {
    if (!stack) return;
    Alert.alert(groupId ? `Remove ${stack.name} from the group?` : `Delete ${stack.name}?`, 'Sessions that use these chips keep them.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteChipStack(stack.id);
            await onDone();
          } catch (e) {
            Alert.alert(
              "Couldn't delete the stack",
              toApiError(e).code === 'not_allowed' ? 'Only whoever added it, or an owner or admin, can.' : 'Check your connection and try again.',
            );
          }
        },
      },
    ]);
  }

  const preview: ChipStack = { id: stack?.id ?? 'new', name: name.trim() || 'New stack', chips: parsed.ok ? parsed.chips : [], createdByName: stack?.createdByName ?? null };

  return (
    <Screen scroll>
      <Stack.Screen
        options={{
          title: stack ? 'Edit stack' : 'New stack',
          headerLeft: () => <HeaderTextButton title="Cancel" onPress={() => void onDone()} />,
          headerRight: () => <HeaderTextButton title="Save" bold busy={busy} onPress={() => void save()} />,
        }}
      />
      <Card>
        <Text style={styles.label}>Preview</Text>
        <View style={styles.nameLine}>
          <Text style={styles.name} numberOfLines={1}>
            {preview.name}
          </Text>
          <Badge title={stackBadge(preview.chips)} tone={stackCents === undefined ? 'muted' : 'gold'} />
        </View>
        <Text style={styles.detail}>
          {stack?.createdByName ? `${colourCount(preview.chips)} · created by ${stack.createdByName}` : colourCount(preview.chips)}
        </Text>
        {preview.chips.length > 0 ? (
          <View style={styles.strip}>
            <ChipStackView chips={preview.chips} spread />
          </View>
        ) : null}
      </Card>
      <FormGroup>
        <TextField variant="row" label="Stack name" value={name} onChangeText={setName} placeholder="$20 buy-in" error={problem?.field === 'name' ? problem.text : null} />
      </FormGroup>
      <SectionTitle>Chips</SectionTitle>
      <ChipRowsEditor
        rows={rows}
        onChange={setRows}
        errorFor={(i) => (problem?.field === `chip:${i}` ? problem.text : null)}
        formatTotal={formatAmount}
      />
      {problem?.field === 'rows' ? <Text style={styles.error}>{problem.text}</Text> : null}
      <Text style={styles.muted}>Set what each colour is worth, and how many of each a standard buy-in gets.</Text>
      {onShare ? <Button title="Share with friends" variant="secondary" onPress={onShare} /> : null}
      {stack ? (
        <Pressable accessibilityRole="button" accessibilityLabel={groupId ? 'Remove from group' : 'Delete stack'} onPress={remove} style={styles.delete} hitSlop={8}>
          <Text style={styles.deleteText}>{groupId ? 'Remove from group' : 'Delete stack'}</Text>
          <Text style={styles.muted}>Sessions that use these chips keep them.</Text>
        </Pressable>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  error: { color: colors.danger, fontSize: 14 },
  muted: { color: colors.muted },
  flex: { flex: 1, minWidth: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  name: { color: colors.text, fontSize: 17, fontWeight: '700', flexShrink: 1 },
  detail: { color: colors.muted, fontSize: 14 },
  sectionLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: space.xs },
  label: { color: colors.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
  delete: { alignItems: 'center', gap: 2, paddingVertical: space.sm },
  deleteText: { color: colors.loss, fontSize: 16, fontWeight: '700' },
  strip: { borderRadius: radius.sm, backgroundColor: colors.background, paddingVertical: space.sm + 4, paddingHorizontal: space.sm },
});
