import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActionSheetIOS, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Json } from '../../api/database.types';
import { getGroup } from '../../api/groups';
import { createPreset, deletePreset, listPresets, updatePreset } from '../../api/presets';
import { toApiError } from '../../api/rpc';
import { MONEY_MODES, moneyModeLabel, type GamePreset, type MoneyMode } from '../../api/types';
import { CHIP_COLORS, chipColor, chipsOf } from '../../games/poker_cash/chips';
import { ChipLegend } from '../../games/poker_cash/ChipLegend';
import { describePokerSettings, pokerSettingsErrorText, type PokerSettings } from '../../games/poker_cash/settings';
import { formatMoney } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Card, Row, SectionTitle } from '../../ui/Card';
import { Chips } from '../../ui/Chips';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { TextField } from '../../ui/TextField';
import { colors, radius, space } from '../../ui/theme';
import {
  chipRowsFrom,
  formValuesFrom,
  nextChipRow,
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
        currency={group.currency}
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
        Presets save your usual stakes so starting a session is one tap. The usual buy-in fills in automatically, and
        with chips set, players buy in with the standard stack and cash out by counting their chips.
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
          {chipsOf(p.settings as PokerSettings).length > 0 ? (
            <ChipLegend chips={chipsOf(p.settings as PokerSettings)} currency={group.currency} />
          ) : null}
        </Card>
      ))}
      <Button title="Add a preset" onPress={() => setEditing('new')} />
    </Screen>
  );
}

function PresetForm({
  groupId,
  currency,
  preset,
  onDone,
}: {
  groupId: string;
  currency: string;
  preset: GamePreset | null;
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
  const set = (field: keyof PresetFormValues) => (text: string) => setValues((v) => ({ ...v, [field]: text }));
  const errorFor = (field: PresetFormField) => (problem?.field === field ? problem.text : null);
  const setChip = (index: number, patch: Partial<ChipFormRow>) =>
    setChipRows((rows) => rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  const addChip = () => {
    const row = nextChipRow(chipRows);
    if (row) setChipRows((rows) => [...rows, row]);
  };
  const pickColor = (index: number) => {
    const free = CHIP_COLORS.filter((c) => c.key === chipRows[index].color || !chipRows.some((r) => r.color === c.key));
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Chip colour', options: [...free.map((c) => c.label), 'Cancel'], cancelButtonIndex: free.length },
      (i) => {
        if (i < free.length) setChip(index, { color: free[i].key });
      },
    );
  };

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
      {chipRows.map((row, index) => {
        const c = chipColor(row.color);
        return (
          <Card key={row.color}>
            <View style={styles.chipHeader}>
              <Pressable
                onPress={() => pickColor(index)}
                accessibilityRole="button"
                accessibilityLabel={`${c.label} chip, change colour`}
                style={({ pressed }) => [styles.chipColor, pressed && styles.pressed]}
              >
                <View style={[styles.swatch, { backgroundColor: c.hex }]} />
                <Text style={styles.chipName}>{c.label}</Text>
              </Pressable>
              <Pressable
                onPress={() => setChipRows((rows) => rows.filter((_, i) => i !== index))}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${c.label.toLowerCase()} chip`}
                hitSlop={12}
              >
                <Text style={styles.remove}>Remove</Text>
              </Pressable>
            </View>
            <View style={styles.chipFields}>
              <View style={styles.chipField}>
                <TextField
                  label={`${c.label} value`}
                  value={row.value}
                  onChangeText={(t) => setChip(index, { value: t })}
                  keyboardType="decimal-pad"
                  placeholder="0.25"
                />
              </View>
              <View style={styles.chipField}>
                <TextField
                  label="In standard stack"
                  value={row.standard}
                  onChangeText={(t) => setChip(index, { standard: t })}
                  keyboardType="number-pad"
                  placeholder="0"
                />
              </View>
            </View>
            {errorFor(`chip:${index}`) ? <Text style={styles.error}>{errorFor(`chip:${index}`)}</Text> : null}
          </Card>
        );
      })}
      {chipRows.length < CHIP_COLORS.length ? <Button title="Add a chip colour" variant="secondary" onPress={addChip} /> : null}
      <Chips label="Money" options={MONEY_MODES} value={moneyMode} onChange={setMoneyMode} format={moneyModeLabel} fill />
      <Button title="Save" onPress={save} busy={busy} />
      {preset ? <Button title="Delete preset" variant="danger" onPress={remove} /> : null}
      <Button title="Cancel" variant="secondary" onPress={() => void onDone()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  muted: { color: colors.muted },
  chipHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chipColor: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  swatch: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: colors.border },
  chipName: { color: colors.text, fontSize: 17, fontWeight: '700' },
  remove: { color: colors.danger, fontWeight: '600' },
  chipFields: { flexDirection: 'row', gap: space.sm },
  chipField: { flex: 1 },
  error: { color: colors.danger, fontSize: 14 },
  pressed: { opacity: 0.6, borderRadius: radius.sm },
});
