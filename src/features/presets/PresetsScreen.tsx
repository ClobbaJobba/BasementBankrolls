import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActionSheetIOS, Alert, StyleSheet, Text, View } from 'react-native';

import { listChipStacks, type ChipStack } from '../../api/chipStacks';
import type { Json } from '../../api/database.types';
import { listMyGroups } from '../../api/groups';
import {
  addSharedPreset,
  createPreset,
  deletePreset,
  dismissPresetShare,
  listMyPresets,
  listPresetShares,
  sharePreset,
  updatePreset,
  type MyPreset,
  type PresetShare,
} from '../../api/presets';
import { toApiError } from '../../api/rpc';
import { MONEY_MODES, moneyModeLabel, type GamePreset, type MoneyMode } from '../../api/types';
import { chipsOf } from '../../games/poker_cash/chips';
import { ChipStackView } from '../../games/poker_cash/ChipStackView';
import { describePokerSettings, pokerSettingsErrorText, type PokerSettings } from '../../games/poker_cash/settings';
import { formatMoney, formatStakes } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Card, SectionTitle } from '../../ui/Card';
import { Chips } from '../../ui/Chips';
import { CreatedByTag } from '../../ui/CreatedByTag';
import { EmptyState } from '../../ui/EmptyState';
import { HeaderAddButton } from '../../ui/HeaderAddButton';
import { IconButton } from '../../ui/IconButton';
import { Pill } from '../../ui/Pill';
import { Screen } from '../../ui/Screen';
import { ScoreBoard, type ScoreBoardRow } from '../../ui/ScoreBoard';
import { SkeletonCard } from '../../ui/Skeleton';
import { ErrorView } from '../../ui/StateViews';
import { TextField } from '../../ui/TextField';
import { colors, radius, space } from '../../ui/theme';
import { ChipRowsEditor } from '../chips/ChipRowsEditor';
import { ShareWithFriends } from '../people/ShareWithFriends';
import {
  chipRowsFrom,
  formValuesFrom,
  settingsFromForm,
  standardStackFromRows,
  type ChipFormRow,
  type PresetFormError,
  type PresetFormField,
  type PresetFormValues,
} from './presetForm';

const formErrorText = (e: PresetFormError) => {
  switch (e) {
    case 'name':
      return 'Give the preset a name (up to 40 characters).';
    case 'money':
      return "That doesn't look like an amount.";
    case 'chip_value':
      return 'Give this chip a value above zero.';
    case 'chip_count':
      return 'Use a whole number of chips (up to 10,000).';
    default:
      return pokerSettingsErrorText[e];
  }
};

/** Presets aren't tied to a group, so amounts show in the currency of your first group (else dollars). */
export function presetCurrency(groups: { currency: string }[]): string {
  return groups[0]?.currency ?? 'USD';
}

/** What a preset's money setting means at the table. */
const moneyLine: Record<MoneyMode, string> = { bank: 'Bank holds it', settle: 'Settle up after' };

/** A preset's scoreboard rows: game, blinds, usual buy-in, any buy-in limits, and the money setting. */
export function presetRows(preset: GamePreset, currency: string): ScoreBoardRow[] {
  const s = preset.settings as PokerSettings;
  const rows: ScoreBoardRow[] = [];
  if (s.variant) rows.push({ label: 'Game', value: s.variant });
  rows.push({
    label: 'Blinds',
    value: s.smallBlindCents !== undefined && s.bigBlindCents !== undefined ? formatStakes(s.smallBlindCents, s.bigBlindCents, currency) : 'Not set',
  });
  if (s.defaultBuyInCents !== undefined) rows.push({ label: 'Usual buy-in', value: formatMoney(s.defaultBuyInCents, currency), tone: 'gold' });
  const min = s.minBuyInCents !== undefined ? formatMoney(s.minBuyInCents, currency) : null;
  const max = s.maxBuyInCents !== undefined ? formatMoney(s.maxBuyInCents, currency) : null;
  if (min || max) rows.push({ label: 'Buy-in limits', value: min && max ? `${min} – ${max}` : min ? `From ${min}` : `Up to ${max}` });
  rows.push({ label: 'Money', value: moneyLine[(preset.money_mode as MoneyMode | undefined) ?? 'bank'] });
  return rows;
}

const isSettle = (preset: GamePreset) => preset.money_mode === 'settle';

/** One of your presets: name and money badge, a share icon, its scoreboard and its chips. */
function PresetCard({ preset, currency, onEdit, onShare }: { preset: MyPreset; currency: string; onEdit(): void; onShare(): void }) {
  const chips = chipsOf(preset.settings as PokerSettings);
  return (
    <Card onPress={onEdit} label={`Edit ${preset.name}`}>
      <View style={styles.head}>
        <View style={styles.flex}>
          <View style={styles.nameLine}>
            <Text style={styles.name} numberOfLines={1}>
              {preset.name}
            </Text>
            <Badge title={isSettle(preset) ? 'Settle up' : 'Bank'} tone={isSettle(preset) ? 'muted' : 'gold'} />
          </View>
          {preset.createdByName ? <Text style={styles.detail}>{`Created by ${preset.createdByName}`}</Text> : null}
        </View>
        <IconButton symbol="square.and.arrow.up" fallback="⇪" label={`Share ${preset.name}`} onPress={onShare} size={20} tint={colors.muted} />
      </View>
      <ScoreBoard rows={presetRows(preset, currency)} />
      {chips.length > 0 ? <ChipStackView chips={chips} /> : null}
    </Card>
  );
}

function SharedPresets({ shares, currency, onAnswer }: { shares: PresetShare[]; currency: string; onAnswer(share: PresetShare, add: boolean): void }) {
  return (
    <View style={styles.waiting}>
      <Text style={styles.waitingTitle}>{`Shared with you · ${shares.length}`}</Text>
      {shares.map((share, i) => {
        const from = share.createdByName && share.createdByName !== share.fromName ? `From ${share.fromName} · created by ${share.createdByName}` : `From ${share.fromName}`;
        return (
          <View key={share.id} style={[styles.shareRow, i > 0 && styles.divider]}>
            <Avatar name={share.fromName} size={38} />
            <View style={styles.flex}>
              <Text style={styles.shareName}>{share.preset.name}</Text>
              <Text style={styles.detail}>{from}</Text>
              <Text style={styles.detail}>{describePokerSettings(share.preset.settings as PokerSettings, currency)}</Text>
            </View>
            <Pill title="Add" primary onPress={() => onAnswer(share, true)} label={`Add ${share.preset.name}`} />
            <Pill title="✕" onPress={() => onAnswer(share, false)} label={`Dismiss ${share.preset.name}`} />
          </View>
        );
      })}
    </View>
  );
}

/**
 * Presets (route /presets, from the side menu): your saved game setups. They're yours, not
 * a group's, so they work in any group you start a game in. The gold + adds one; each card
 * shows its stakes on a scoreboard with its chips, and the corner icon shares it with
 * friends. Presets friends send you wait in a gold card at the top until you add or dismiss them.
 */
export function PresetsScreen() {
  const state = useAsync(async () => {
    const [presets, shares, groups] = await Promise.all([listMyPresets(), listPresetShares(), listMyGroups()]);
    return { presets, shares, currency: presetCurrency(groups) };
  }, []);
  // null = list view; 'new' = blank form; otherwise the preset being edited.
  const [editing, setEditing] = useState<MyPreset | 'new' | null>(null);
  const [sharing, setSharing] = useState<MyPreset | null>(null);

  useFocusEffect(
    useCallback(() => {
      void state.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const header = (
    <Stack.Screen
      options={{ title: 'Game Presets', headerRight: () => <HeaderAddButton label="Add a preset" onPress={() => setEditing('new')} /> }}
    />
  );

  if (state.loading && !state.data) {
    return (
      <Screen scroll>
        {header}
        <SkeletonCard lines={1} block={90} />
        <SkeletonCard lines={1} block={90} />
      </Screen>
    );
  }
  if (!state.data) return <ErrorView onRetry={state.reload} />;
  const { presets, shares, currency } = state.data;

  if (sharing) {
    return (
      <>
        <Stack.Screen options={{ headerRight: () => null }} />
        <ShareWithFriends
          title={`Share ${sharing.name}`}
          intro="Friends you pick can add this preset to their own list. It shows who created it."
          sentText={`${sharing.name} is waiting in their presets for them to add.`}
          onSend={(ids) => sharePreset(sharing.id, ids)}
          onDone={() => setSharing(null)}
        />
      </>
    );
  }

  if (editing) {
    return (
      <PresetForm
        key={editing === 'new' ? 'new' : editing.id}
        currency={currency}
        preset={editing === 'new' ? null : editing}
        onShare={editing === 'new' ? undefined : () => setSharing(editing)}
        onDone={async () => {
          setEditing(null);
          await state.reload();
        }}
      />
    );
  }

  async function answerShare(share: PresetShare, add: boolean) {
    try {
      if (add) await addSharedPreset(share.id);
      else await dismissPresetShare(share.id);
      await state.reload();
    } catch {
      Alert.alert(add ? "Couldn't add the preset" : "Couldn't dismiss the preset", 'Check your connection and try again.');
    }
  }

  return (
    <Screen scroll>
      {header}
      {shares.length > 0 ? <SharedPresets shares={shares} currency={currency} onAnswer={(sh, add) => void answerShare(sh, add)} /> : null}
      {presets.length > 0 ? (
        <View style={styles.sectionLine}>
          <SectionTitle>{`Your presets · ${presets.length}`}</SectionTitle>
          <Text style={styles.detail}>Tap to edit</Text>
        </View>
      ) : null}
      {presets.map((p) => (
        <PresetCard key={p.id} preset={p} currency={currency} onEdit={() => setEditing(p)} onShare={() => setSharing(p)} />
      ))}
      {presets.length === 0 ? (
        <EmptyState
          emoji="🃏"
          title="No presets yet"
          text="Save your usual stakes and chips once, and starting a session in any group is one tap."
          action={{ title: 'Add a preset', onPress: () => setEditing('new') }}
        />
      ) : null}
    </Screen>
  );
}

function PresetForm({
  currency,
  preset,
  onShare,
  onDone,
}: {
  currency: string;
  preset: MyPreset | null;
  onShare?: () => void;
  onDone(): Promise<void>;
}) {
  const [values, setValues] = useState<PresetFormValues>(() =>
    formValuesFrom(preset?.name ?? '', (preset?.settings as PokerSettings | undefined) ?? {}),
  );
  const [chipRows, setChipRows] = useState<ChipFormRow[]>(() => chipRowsFrom((preset?.settings as PokerSettings | undefined) ?? {}));
  const stackCents = standardStackFromRows(chipRows);
  const [moneyMode, setMoneyMode] = useState<MoneyMode>((preset?.money_mode as MoneyMode | undefined) ?? 'bank');
  const [problem, setProblem] = useState<{ field: PresetFormField; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const stacks = useAsync<ChipStack[]>(() => listChipStacks(), []);
  const set = (field: keyof PresetFormValues) => (text: string) => setValues((v) => ({ ...v, [field]: text }));
  const errorFor = (field: PresetFormField) => (problem?.field === field ? problem.text : null);

  function pickSavedStack() {
    const saved = stacks.data ?? [];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Use a saved chip stack', options: [...saved.map((s) => s.name), 'Cancel'], cancelButtonIndex: saved.length },
      (i) => {
        if (i < saved.length) setChipRows(chipRowsFrom({ chips: saved[i].chips }));
      },
    );
  }

  async function save() {
    const r = settingsFromForm(values, chipRows);
    if (!r.ok) {
      setProblem({ field: r.field, text: formErrorText(r.error) });
      return;
    }
    setProblem(null);
    setBusy(true);
    try {
      const settings = r.settings as Json;
      if (preset) await updatePreset(preset.id, r.name, settings, moneyMode);
      else await createPreset(r.name, settings, undefined, moneyMode);
      await onDone();
    } catch {
      Alert.alert("Couldn't save the preset", 'Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  function remove() {
    if (!preset) return;
    Alert.alert(`Delete ${preset.name}?`, 'Past sessions keep their stakes, and friends you shared it with keep their copies.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deletePreset(preset.id);
            await onDone();
          } catch (e) {
            Alert.alert("Couldn't delete the preset", toApiError(e).code === 'not_found' ? 'It was already deleted.' : 'Check your connection and try again.');
          }
        },
      },
    ]);
  }

  return (
    <Screen scroll>
      <Stack.Screen options={{ title: preset ? 'Edit preset' : 'New preset', headerRight: () => null }} />
      {preset ? <CreatedByTag name={preset.createdByName} /> : null}
      <TextField label="Name" value={values.name} onChangeText={set('name')} placeholder="Friday 10/20" error={errorFor('name')} />
      <TextField label="Game" value={values.variant} onChangeText={set('variant')} placeholder="NLH" error={errorFor('variant')} />
      <TextField label="Small blind" value={values.smallBlind} onChangeText={set('smallBlind')} keyboardType="decimal-pad" placeholder="0.10" error={errorFor('smallBlind')} />
      <TextField label="Big blind" value={values.bigBlind} onChangeText={set('bigBlind')} keyboardType="decimal-pad" placeholder="0.20" error={errorFor('bigBlind')} />
      {stackCents === undefined ? (
        <TextField label="Usual buy-in (optional)" value={values.defaultBuyIn} onChangeText={set('defaultBuyIn')} keyboardType="decimal-pad" error={errorFor('defaultBuyIn')} />
      ) : (
        <Text style={styles.muted}>{`Usual buy-in: ${formatMoney(stackCents, currency)}, the standard stack below.`}</Text>
      )}
      <TextField label="Minimum buy-in (optional)" value={values.minBuyIn} onChangeText={set('minBuyIn')} keyboardType="decimal-pad" error={errorFor('minBuyIn')} />
      <TextField label="Maximum buy-in (optional)" value={values.maxBuyIn} onChangeText={set('maxBuyIn')} keyboardType="decimal-pad" error={errorFor('maxBuyIn')} />
      <SectionTitle>Chips (optional)</SectionTitle>
      <Text style={styles.muted}>
        Set what each colour is worth, and how many of each a standard buy-in gets. Players then buy in with the standard
        stack and cash out by counting their chips.
      </Text>
      {stacks.data && stacks.data.length > 0 ? (
        <Button title="Use a saved chip stack" variant="secondary" onPress={pickSavedStack} />
      ) : null}
      <ChipRowsEditor rows={chipRows} onChange={setChipRows} errorFor={(i) => errorFor(`chip:${i}`)} />
      <Chips label="Money" options={MONEY_MODES} value={moneyMode} onChange={setMoneyMode} format={moneyModeLabel} fill />
      <Button title="Save" onPress={save} busy={busy} />
      {onShare ? <Button title="Share with friends" variant="secondary" onPress={onShare} /> : null}
      {preset ? <Button title="Delete preset" variant="danger" onPress={remove} /> : null}
      <Button title="Cancel" variant="secondary" onPress={() => void onDone()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  muted: { color: colors.muted },
  flex: { flex: 1, minWidth: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  name: { color: colors.text, fontSize: 17, fontWeight: '700', flexShrink: 1 },
  detail: { color: colors.muted, fontSize: 14 },
  sectionLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: space.xs },
  waiting: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: '#5A4A1E',
    paddingHorizontal: space.md,
    paddingVertical: space.sm + 4,
  },
  waitingTitle: { color: colors.accent, fontSize: 12, fontWeight: '800', letterSpacing: 0.6, textTransform: 'uppercase' },
  shareRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 4, paddingVertical: space.sm + 2 },
  shareName: { color: colors.text, fontSize: 16, fontWeight: '600' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
