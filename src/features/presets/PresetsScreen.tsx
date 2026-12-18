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
import { ChipLegend } from '../../games/poker_cash/ChipLegend';
import { describePokerSettings, pokerSettingsErrorText, type PokerSettings } from '../../games/poker_cash/settings';
import { formatMoney } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Card, Row, SectionTitle } from '../../ui/Card';
import { Chips } from '../../ui/Chips';
import { CreatedByTag } from '../../ui/CreatedByTag';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { TextField } from '../../ui/TextField';
import { colors, space } from '../../ui/theme';
import { Body } from '../../ui/Title';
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

function PresetSummary({ preset, currency }: { preset: GamePreset; currency: string }) {
  const settings = preset.settings as PokerSettings;
  return (
    <>
      <Row
        left={preset.name}
        sub={describePokerSettings(settings, currency) + (preset.money_mode === 'settle' ? ` · ${moneyModeLabel('settle')}` : '')}
      />
      {chipsOf(settings).length > 0 ? <ChipLegend chips={chipsOf(settings)} currency={currency} /> : null}
    </>
  );
}


/**
 * Presets (route /presets, from the side menu): your saved game setups. They're yours, not
 * a group's, so they work in any group you start a game in. Share one with friends; presets
 * friends send you wait at the top until you add or dismiss them.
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

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) return <ErrorView onRetry={state.reload} />;
  const { presets, shares, currency } = state.data;

  if (sharing) {
    return (
      <ShareWithFriends
        title={`Share ${sharing.name}`}
        intro="Friends you pick can add this preset to their own list. It shows who created it."
        sentText={`${sharing.name} is waiting in their presets for them to add.`}
        onSend={(ids) => sharePreset(sharing.id, ids)}
        onDone={() => setSharing(null)}
      />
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
      <Stack.Screen options={{ title: 'Game Presets' }} />
      <Text style={styles.muted}>
        Presets save your usual stakes so starting a session is one tap, in any group. The usual buy-in fills in
        automatically, and with chips set, players buy in with the standard stack and cash out by counting their chips.
      </Text>
      {shares.length > 0 ? <SectionTitle>Shared with you</SectionTitle> : null}
      {shares.map((share) => (
        <Card key={share.id}>
          <PresetSummary preset={share.preset} currency={currency} />
          <CreatedByTag name={share.createdByName} />
          <Text style={styles.muted}>{`Sent by ${share.fromName}`}</Text>
          <View style={styles.actions}>
            <View style={styles.action}>
              <Button title="Add" onPress={() => void answerShare(share, true)} />
            </View>
            <View style={styles.action}>
              <Button title="Dismiss" variant="secondary" onPress={() => void answerShare(share, false)} />
            </View>
          </View>
        </Card>
      ))}
      {presets.length > 0 ? <SectionTitle>Your presets</SectionTitle> : null}
      {presets.map((p) => (
        <Card key={p.id} onPress={() => setEditing(p)} label={`Edit ${p.name}`}>
          <PresetSummary preset={p} currency={currency} />
          <CreatedByTag name={p.createdByName} />
        </Card>
      ))}
      {presets.length === 0 ? <Body muted>No presets yet.</Body> : null}
      <Button title="Add a preset" onPress={() => setEditing('new')} />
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
      <Stack.Screen options={{ title: preset ? 'Edit preset' : 'New preset' }} />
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
  actions: { flexDirection: 'row', gap: space.sm },
  action: { flex: 1 },
});
