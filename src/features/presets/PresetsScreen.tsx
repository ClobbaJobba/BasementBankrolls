import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Text } from 'react-native';

import type { Json } from '../../api/database.types';
import { getGroup } from '../../api/groups';
import { createPreset, deletePreset, listPresets, updatePreset } from '../../api/presets';
import { toApiError } from '../../api/rpc';
import { MONEY_MODES, moneyModeLabel, type GamePreset, type MoneyMode } from '../../api/types';
import { describePokerSettings, pokerSettingsErrorText, type PokerSettings } from '../../games/poker_cash/settings';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Card, Row, SectionTitle } from '../../ui/Card';
import { Chips } from '../../ui/Chips';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { TextField } from '../../ui/TextField';
import { colors } from '../../ui/theme';
import { formValuesFrom, settingsFromForm, type PresetFormError, type PresetFormValues } from './presetForm';

const formErrorText = (e: PresetFormError) =>
  e === 'name' ? 'Give the preset a name (up to 40 characters).' : e === 'money' ? "That doesn't look like an amount." : pokerSettingsErrorText[e];

/** Lists a group's game presets. Whoever may start sessions in the group may add and edit them. */
export function PresetsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useAsync(async () => {
    const [group, presets] = await Promise.all([getGroup(id), listPresets(id)]);
    return { group, presets };
  }, [id]);
  // null = list view; 'new' = blank form; otherwise the preset being edited.
  const [editing, setEditing] = useState<GamePreset | 'new' | null>(null);

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) return <ErrorView onRetry={state.reload} />;
  const { group, presets } = state.data;

  if (editing) {
    return (
      <PresetForm
        key={editing === 'new' ? 'new' : editing.id}
        groupId={group.id}
        preset={editing === 'new' ? null : editing}
        onDone={async () => {
          setEditing(null);
          await state.reload();
        }}
      />
    );
  }

  return (
    <Screen scroll>
      <Stack.Screen options={{ title: 'Game presets' }} />
      <Text style={{ color: colors.muted }}>
        Presets save your usual stakes so starting a session is one tap. The usual buy-in fills in automatically.
      </Text>
      {presets.length > 0 ? <SectionTitle>Saved</SectionTitle> : null}
      {presets.map((p) => (
        <Card key={p.id} onPress={() => setEditing(p)} label={`Edit ${p.name}`}>
          <Row
            left={p.name}
            sub={
              describePokerSettings(p.settings as PokerSettings, group.currency) +
              (p.money_mode === 'settle' ? ` · ${moneyModeLabel('settle')}` : '')
            }
          />
        </Card>
      ))}
      <Button title="Add a preset" onPress={() => setEditing('new')} />
    </Screen>
  );
}

function PresetForm({ groupId, preset, onDone }: { groupId: string; preset: GamePreset | null; onDone(): Promise<void> }) {
  const [values, setValues] = useState<PresetFormValues>(() =>
    formValuesFrom(preset?.name ?? '', (preset?.settings as PokerSettings | undefined) ?? {}),
  );
  const [moneyMode, setMoneyMode] = useState<MoneyMode>((preset?.money_mode as MoneyMode | undefined) ?? 'bank');
  const [problem, setProblem] = useState<{ field: keyof PresetFormValues; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (field: keyof PresetFormValues) => (text: string) => setValues((v) => ({ ...v, [field]: text }));
  const errorFor = (field: keyof PresetFormValues) => (problem?.field === field ? problem.text : null);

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
      else await createPreset(groupId, r.name, settings, undefined, moneyMode);
      await onDone();
    } catch (e) {
      const code = toApiError(e).code;
      Alert.alert(
        "Couldn't save the preset",
        code === 'not_allowed' ? 'In this group, only the owner and admins can manage presets.' : 'Check your connection and try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  function remove() {
    if (!preset) return;
    Alert.alert(`Delete ${preset.name}?`, 'Past sessions keep their stakes.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deletePreset(preset.id);
            await onDone();
          } catch {
            Alert.alert("Couldn't delete the preset", 'Check your connection and try again.');
          }
        },
      },
    ]);
  }

  return (
    <Screen scroll>
      <Stack.Screen options={{ title: preset ? 'Edit preset' : 'New preset' }} />
      <TextField label="Name" value={values.name} onChangeText={set('name')} placeholder="Friday 10/20" error={errorFor('name')} />
      <TextField label="Game" value={values.variant} onChangeText={set('variant')} placeholder="NLH" error={errorFor('variant')} />
      <TextField label="Small blind" value={values.smallBlind} onChangeText={set('smallBlind')} keyboardType="decimal-pad" placeholder="0.10" error={errorFor('smallBlind')} />
      <TextField label="Big blind" value={values.bigBlind} onChangeText={set('bigBlind')} keyboardType="decimal-pad" placeholder="0.20" error={errorFor('bigBlind')} />
      <TextField label="Usual buy-in (optional)" value={values.defaultBuyIn} onChangeText={set('defaultBuyIn')} keyboardType="decimal-pad" error={errorFor('defaultBuyIn')} />
      <TextField label="Minimum buy-in (optional)" value={values.minBuyIn} onChangeText={set('minBuyIn')} keyboardType="decimal-pad" error={errorFor('minBuyIn')} />
      <TextField label="Maximum buy-in (optional)" value={values.maxBuyIn} onChangeText={set('maxBuyIn')} keyboardType="decimal-pad" error={errorFor('maxBuyIn')} />
      <Chips label="Money" options={MONEY_MODES} value={moneyMode} onChange={setMoneyMode} format={moneyModeLabel} fill />
      <Button title="Save" onPress={save} busy={busy} />
      {preset ? <Button title="Delete preset" variant="danger" onPress={remove} /> : null}
      <Button title="Cancel" variant="secondary" onPress={() => void onDone()} />
    </Screen>
  );
}
