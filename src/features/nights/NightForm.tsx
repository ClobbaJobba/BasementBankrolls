import DateTimePicker from '@react-native-community/datetimepicker';
import { useState, type ReactNode } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { listChipStacks, listGroupChipStacks } from '../../api/chipStacks';
import { getGroup } from '../../api/groups';
import type { GameNight, NightInput } from '../../api/nights';
import { listGroupPresets, listMyPresets } from '../../api/presets';
import { toApiError } from '../../api/rpc';
import { getLastSetup } from '../../api/sessions';
import type { MoneyMode } from '../../api/types';
import { getGame, liveGames } from '../../games/registry';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { SectionTitle } from '../../ui/Card';
import { Dropdown } from '../../ui/Dropdown';
import { FormGroup } from '../../ui/FormGroup';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { TextField } from '../../ui/TextField';
import { colors, space } from '../../ui/theme';
import { nightErrorText } from './nightText';
import { defaultNightTime, NO_CHIPS, nightSetups, parseSeats, setupInput, type KeptSetup } from './setups';

/**
 * When and where, how many seats, and what to play: New game's Later side, and changing a
 * night. A new one starts from the group's last setup; `night` fills it in from that night.
 */
export function NightForm({ groupId, night, header, submitTitle, onSave }: { groupId: string; night?: GameNight; header?: ReactNode; submitTitle: string; onSave(input: NightInput): Promise<void> }) {
  const state = useAsync(async () => {
    const [group, groupPresets, myPresets, groupStacks, myStacks, last] = await Promise.all([
      getGroup(groupId),
      listGroupPresets(groupId),
      listMyPresets(),
      listGroupChipStacks(groupId),
      listChipStacks(),
      night ? null : getLastSetup(groupId),
    ]);
    return { group, groupPresets, myPresets, groupStacks, myStacks, last };
  }, [groupId]);
  const [at, setAt] = useState(() => (night ? new Date(night.startsAt) : defaultNightTime(new Date())));
  const [place, setPlace] = useState(night?.place ?? '');
  const [address, setAddress] = useState(night?.address ?? '');
  const [seats, setSeats] = useState(night?.seats ? String(night.seats) : '');
  const [note, setNote] = useState(night?.note ?? '');
  // Null until picked: the first setup in the menu, and that setup's own money mode.
  const [setupKey, setSetupKey] = useState<string | null>(null);
  const [moneyMode, setMoneyMode] = useState<MoneyMode | null>(null);
  const [stackId, setStackId] = useState(NO_CHIPS);
  const [busy, setBusy] = useState(false);

  if (!state.data) {
    return (
      <Screen header={header}>{state.error ? <ErrorView onRetry={state.reload} /> : <Loading />}</Screen>
    );
  }
  const { group, groupPresets, myPresets, groupStacks, myStacks, last } = state.data;
  const kept: KeptSetup | null = night
    ? { label: night.presetName ?? 'As it is now', gameKind: night.gameKind, settings: night.settings, presetId: night.presetId, moneyMode: night.moneyMode }
    : last
      ? { label: 'Same as last time', gameKind: last.gameKind, settings: last.settings, presetId: last.presetId, moneyMode: last.moneyMode }
      : null;
  const setups = nightSetups(kept, groupPresets, myPresets, liveGames(), group.currency);
  const setup = setups.find((s) => s.key === setupKey) ?? setups[0];
  const money = moneyMode ?? setup.moneyMode;
  const stacks = [...groupStacks, ...myStacks];
  const stack = stacks.find((s) => s.id === stackId);
  const chips = setup.gameKind === 'poker_cash' && !setup.whole && stacks.length > 0;
  const parsedSeats = parseSeats(seats);
  const input = setupInput(setup, chips ? stack : undefined);
  const stakes = getGame(input.gameKind).describeSettings?.(input.settings, group.currency);

  /** The two pickers each change their half of the same moment. */
  function pickDay(d: Date) {
    setAt((t) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), t.getHours(), t.getMinutes()));
  }
  function pickTime(d: Date) {
    setAt((t) => new Date(t.getFullYear(), t.getMonth(), t.getDate(), d.getHours(), d.getMinutes()));
  }

  async function save() {
    if (!parsedSeats.ok) return;
    if (at.getTime() < Date.now()) {
      Alert.alert('Check the time', nightErrorText('night_in_past'));
      return;
    }
    setBusy(true);
    try {
      await onSave({ startsAt: at, place, address, seats: parsedSeats.seats, note, moneyMode: money, ...input });
    } catch (e) {
      Alert.alert(night ? "Couldn't save the changes" : "Couldn't schedule the game", nightErrorText(toApiError(e).code));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen scroll header={header} footer={<Button title={submitTitle} onPress={() => void save()} busy={busy} disabled={!parsedSeats.ok} />}>
      <SectionTitle>When and where</SectionTitle>
      <FormGroup>
        <View style={styles.line}>
          <Text style={styles.label}>Date</Text>
          <DateTimePicker value={at} mode="date" display="compact" minimumDate={new Date()} onChange={(_e, d) => d && pickDay(d)} accessibilityLabel="Date" />
        </View>
        <View style={styles.line}>
          <Text style={styles.label}>Time</Text>
          <DateTimePicker value={at} mode="time" display="compact" onChange={(_e, d) => d && pickTime(d)} accessibilityLabel="Time" />
        </View>
        <TextField variant="row" label="Place" placeholder="My place" value={place} onChangeText={setPlace} maxLength={60} />
        <TextField variant="row" label="Address" placeholder="Optional" value={address} onChangeText={setAddress} maxLength={200} />
        <TextField
          variant="row"
          label="Seats"
          placeholder="No limit"
          value={seats}
          onChangeText={setSeats}
          keyboardType="number-pad"
          maxLength={2}
          error={parsedSeats.ok ? null : 'Use 2 to 50, or leave it blank for no limit.'}
        />
      </FormGroup>

      <SectionTitle>Game</SectionTitle>
      <FormGroup>
        <View style={styles.line}>
          <Text style={styles.label}>Setup</Text>
          <Dropdown
            label="Setup"
            single
            options={setups}
            selected={[setup.key]}
            onChange={(k) => {
              setSetupKey(k[0]);
              setMoneyMode(null);
            }}
          />
        </View>
        {stakes ? (
          <View style={styles.line}>
            <Text style={styles.label}>Stakes</Text>
            <Text style={styles.value}>{stakes}</Text>
          </View>
        ) : null}
        {chips ? (
          <View style={styles.line}>
            <Text style={styles.label}>Chips</Text>
            <Dropdown
              label="Chips"
              single
              options={[{ key: NO_CHIPS, label: "Don't track" }, ...stacks.map((s) => ({ key: s.id, label: s.name }))]}
              selected={[stack ? stackId : NO_CHIPS]}
              onChange={(k) => setStackId(k[0])}
            />
          </View>
        ) : null}
        <View style={styles.line}>
          <Text style={styles.label}>Money</Text>
          <Dropdown
            label="Money"
            single
            options={[
              { key: 'bank', label: 'Bank', hint: 'The bank pays out the cash-outs' },
              { key: 'settle', label: 'Settle up', hint: 'Losers pay winners after' },
            ]}
            selected={[money]}
            onChange={(k) => setMoneyMode(k[0] as MoneyMode)}
          />
        </View>
      </FormGroup>

      <SectionTitle>Note</SectionTitle>
      <FormGroup>
        <TextField variant="area" label="Anything to know" placeholder="Bring cash" value={note} onChangeText={setNote} multiline maxLength={300} />
      </FormGroup>
      <Text style={styles.help}>{`Everyone in ${group.name} can answer In, Maybe or Out. The address only shows to people who are in.`}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, paddingVertical: space.sm },
  label: { color: colors.text, fontSize: 16 },
  value: { color: colors.text, fontSize: 15, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  help: { color: colors.muted, fontSize: 14, lineHeight: 20 },
});
