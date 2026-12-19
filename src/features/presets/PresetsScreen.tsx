import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Json } from '../../api/database.types';
import { listMyGroups } from '../../api/groups';
import {
  addSharedPreset,
  createGroupPreset,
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
import { describePokerSettings, pokerSettingsErrorText, type PokerSettings } from '../../games/poker_cash/settings';
import { formatMoney, formatStakes } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Card, SectionTitle } from '../../ui/Card';
import { CreatedByTag } from '../../ui/CreatedByTag';
import { EmptyState } from '../../ui/EmptyState';
import { FormGroup } from '../../ui/FormGroup';
import { HeaderAddButton } from '../../ui/HeaderAddButton';
import { HeaderTextButton } from '../../ui/HeaderTextButton';
import { IconButton } from '../../ui/IconButton';
import { Screen } from '../../ui/Screen';
import { ScoreBoard, type ScoreBoardRow } from '../../ui/ScoreBoard';
import { SegmentedTabs } from '../../ui/SegmentedTabs';
import { ShareInbox } from '../../ui/ShareInbox';
import { SkeletonCard } from '../../ui/Skeleton';
import { ErrorView } from '../../ui/StateViews';
import { TextField } from '../../ui/TextField';
import { colors, space } from '../../ui/theme';
import { ShareWithFriends } from '../people/ShareWithFriends';
import {
  formValuesFrom,
  previewSettings,
  settingsFromForm,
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

/** One of your presets: name and money badge, a share icon, and its stakes on a scoreboard. */
function PresetCard({ preset, currency, onEdit, onShare }: { preset: MyPreset; currency: string; onEdit(): void; onShare(): void }) {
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
    </Card>
  );
}

/**
 * Presets (route /presets, from the side menu): your saved game setups. They're yours, not
 * a group's, so they work in any group you start a game in. They're stakes only: chips
 * differ from one home game to the next, so they're picked per session on Start a session.
 * The gold + adds one; each card shows its stakes on a scoreboard, and the corner icon
 * shares it with friends. Presets friends send you wait in a gold card at the top until you add or dismiss them.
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
      options={{ title: 'Game Presets', headerLeft: undefined, headerRight: () => <HeaderAddButton label="Add a preset" onPress={() => setEditing('new')} /> }}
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
        <Stack.Screen options={{ headerLeft: undefined, headerRight: () => null }} />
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
      {shares.length > 0 ? (
        <ShareInbox
          items={shares.map((sh) => ({
            id: sh.id,
            name: sh.preset.name,
            fromName: sh.fromName,
            createdByName: sh.createdByName,
            detail: describePokerSettings(sh.preset.settings as PokerSettings, currency),
            onAdd: () => void answerShare(sh, true),
            onDismiss: () => void answerShare(sh, false),
          }))}
        />
      ) : null}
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
          text="Save your usual stakes once, and starting a session in any group is one tap. Chips are picked when you start each session."
          action={{ title: 'Add a preset', onPress: () => setEditing('new') }}
        />
      ) : null}
    </Screen>
  );
}

const MONEY_TABS = MONEY_MODES;

/**
 * Add or edit a preset: Cancel and Save in the header, a live preview of the list card at
 * the top, then the game, the blinds side by side, the buy-in rows and Bank / Settle up.
 * Share and Delete come last. With groupId, a new preset goes in that group's list.
 */
export function PresetForm({
  currency,
  preset,
  groupId,
  onShare,
  onDone,
}: {
  currency: string;
  preset: (GamePreset & { createdByName?: string | null }) | null;
  /** Add the new preset to this group's presets instead of yours. */
  groupId?: string;
  onShare?: () => void;
  onDone(): Promise<void>;
}) {
  const [values, setValues] = useState<PresetFormValues>(() =>
    formValuesFrom(preset?.name ?? '', (preset?.settings as PokerSettings | undefined) ?? {}),
  );
  const [moneyMode, setMoneyMode] = useState<MoneyMode>((preset?.money_mode as MoneyMode | undefined) ?? 'bank');
  const [problem, setProblem] = useState<{ field: PresetFormField; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (field: keyof PresetFormValues) => (text: string) => setValues((v) => ({ ...v, [field]: text }));
  const errorFor = (field: PresetFormField) => (problem?.field === field ? problem.text : null);
  const preview = { name: values.name.trim() || 'New preset', money_mode: moneyMode, settings: previewSettings(values) } as GamePreset;

  async function save() {
    const r = settingsFromForm(values);
    if (!r.ok) {
      setProblem({ field: r.field, text: formErrorText(r.error) });
      return;
    }
    setProblem(null);
    setBusy(true);
    try {
      const settings = r.settings as Json;
      if (preset) await updatePreset(preset.id, r.name, settings, moneyMode);
      else if (groupId) await createGroupPreset(groupId, r.name, settings, undefined, moneyMode);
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
    const inGroup = !!(groupId || preset.group_id);
    Alert.alert(
      inGroup ? `Remove ${preset.name} from the group?` : `Delete ${preset.name}?`,
      inGroup ? 'Past sessions keep their stakes, and anyone who saved a copy keeps it.' : 'Past sessions keep their stakes, and friends you shared it with keep their copies.',
      [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deletePreset(preset.id);
            await onDone();
          } catch (e) {
            const code = toApiError(e).code;
            Alert.alert(
              "Couldn't delete the preset",
              code === 'not_found' ? 'It was already deleted.' : code === 'not_allowed' ? 'Only whoever added it, or an owner or admin, can.' : 'Check your connection and try again.',
            );
          }
        },
      },
      ],
    );
  }

  return (
    <Screen scroll>
      <Stack.Screen
        options={{
          title: preset ? 'Edit preset' : 'New preset',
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
          <Badge title={isSettle(preview) ? 'Settle up' : 'Bank'} tone={isSettle(preview) ? 'muted' : 'gold'} />
        </View>
        <ScoreBoard rows={presetRows(preview, currency)} />
        {preset?.createdByName && !preset.group_id ? <CreatedByTag name={preset.createdByName} /> : null}
      </Card>
      <SectionTitle>The game</SectionTitle>
      <FormGroup>
        <TextField variant="row" label="Name" value={values.name} onChangeText={set('name')} placeholder="Friday 10/20" error={errorFor('name')} />
        <TextField variant="row" label="Game" value={values.variant} onChangeText={set('variant')} placeholder="NLH" error={errorFor('variant')} />
      </FormGroup>
      <SectionTitle>Blinds</SectionTitle>
      <View style={styles.duo}>
        <TextField variant="box" label="Small blind" value={values.smallBlind} onChangeText={set('smallBlind')} keyboardType="decimal-pad" placeholder="0.10" error={errorFor('smallBlind')} />
        <TextField variant="box" label="Big blind" value={values.bigBlind} onChangeText={set('bigBlind')} keyboardType="decimal-pad" placeholder="0.20" error={errorFor('bigBlind')} />
      </View>
      <SectionTitle>Buy-in</SectionTitle>
      <FormGroup>
        <TextField variant="row" label="Usual buy-in" value={values.defaultBuyIn} onChangeText={set('defaultBuyIn')} keyboardType="decimal-pad" placeholder="Optional" error={errorFor('defaultBuyIn')} />
        <TextField variant="row" label="Minimum" value={values.minBuyIn} onChangeText={set('minBuyIn')} keyboardType="decimal-pad" placeholder="Optional" error={errorFor('minBuyIn')} />
        <TextField variant="row" label="Maximum" value={values.maxBuyIn} onChangeText={set('maxBuyIn')} keyboardType="decimal-pad" placeholder="Optional" error={errorFor('maxBuyIn')} />
      </FormGroup>
      <SectionTitle>Money</SectionTitle>
      <SegmentedTabs<MoneyMode> label="Money" tabs={MONEY_TABS} value={moneyMode} onChange={setMoneyMode} format={moneyModeLabel} />
      <Text style={styles.muted}>Chips are picked when you start each session, since every home game has its own set.</Text>
      {onShare ? <Button title="Share with friends" variant="secondary" onPress={onShare} /> : null}
      {preset ? (
        <Pressable accessibilityRole="button" accessibilityLabel={preset.group_id ? 'Remove from group' : 'Delete preset'} onPress={remove} style={styles.delete} hitSlop={8}>
          <Text style={styles.deleteText}>{preset.group_id ? 'Remove from group' : 'Delete preset'}</Text>
          <Text style={styles.muted}>Past sessions keep their stakes.</Text>
        </Pressable>
      ) : null}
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
  label: { color: colors.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
  duo: { flexDirection: 'row', gap: space.sm + 2 },
  delete: { alignItems: 'center', gap: 2, paddingVertical: space.sm },
  deleteText: { color: colors.loss, fontSize: 16, fontWeight: '700' },
});
