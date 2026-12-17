import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';

import { getGroup } from '../../api/groups';
import { listChipStacks, saveChipStack } from '../../api/chipStacks';
import type { Json } from '../../api/database.types';
import { listMyPresets } from '../../api/presets';
import { toApiError } from '../../api/rpc';
import { startSession } from '../../api/sessions';
import { MONEY_MODES, moneyModeLabel, type GamePreset, type MoneyMode } from '../../api/types';
import { chipsOf, describeChips, withChips, type PokerChip } from '../../games/poker_cash/chips';
import { describePokerSettings, type PokerSettings } from '../../games/poker_cash/settings';
import { liveGames } from '../../games/registry';
import type { GameKind } from '../../games/types';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Chips } from '../../ui/Chips';
import { Screen } from '../../ui/Screen';
import { TextField } from '../../ui/TextField';
import { ErrorView, Loading } from '../../ui/StateViews';
import { colors } from '../../ui/theme';
import { Body } from '../../ui/Title';
import { ChipRowsEditor } from '../chips/ChipRowsEditor';
import { chipsFromRows, type ChipFormRow } from '../presets/presetForm';

/** The "no preset" choice in the preset picker. */
export const NO_PRESET = 'none';
/** The chip choices besides saved stacks: the preset's own chips, a stack built here, or none. */
export const PRESET_CHIPS = 'preset';
export const CUSTOM_CHIPS = 'custom';
export const NO_CHIPS = 'none';

/** Starting-session error codes, in words. */
export function startErrorText(code: string): string {
  switch (code) {
    case 'already_in_live_session':
      return "You're already in a live session. Cash out there first.";
    case 'not_allowed':
      return 'In this group, only the owner and admins can start sessions.';
    default:
      return 'Check your connection and try again.';
  }
}

/** Pick the game (only games played live; flips are logged from the group page), then a preset or none, then start. */
export function NewSessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useAsync(async () => {
    const [group, presets, stacks] = await Promise.all([getGroup(id), listMyPresets(), listChipStacks()]);
    return { group, presets, stacks };
  }, [id]);
  const games = liveGames();
  const [game, setGame] = useState<GameKind>(games[0].key);
  const [presetId, setPresetId] = useState<string>(NO_PRESET);
  // Bank unless a preset says otherwise; picking a preset sets it, and it can still be changed.
  const [moneyMode, setMoneyMode] = useState<MoneyMode>('bank');
  // Which chips to play with: the preset's own, a saved stack's id, or none.
  const [chipChoice, setChipChoice] = useState<string>(NO_CHIPS);
  // A stack built on this screen (Build a custom stack), and the name to save it under, if any.
  const [customRows, setCustomRows] = useState<ChipFormRow[]>([{ color: 'white', value: '', standard: '' }]);
  const [customName, setCustomName] = useState('');
  const [chipProblem, setChipProblem] = useState<{ index: number | null; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) return <ErrorView onRetry={state.reload} />;

  const { group, presets, stacks } = state.data;
  const gamePresets = presets.filter((p) => p.game_kind === game);
  const chosen: GamePreset | undefined = gamePresets.find((p) => p.id === presetId);
  const presetChips = chipsOf(chosen?.settings as PokerSettings | undefined);
  const chipOptions = [...(presetChips.length > 0 ? [PRESET_CHIPS] : []), ...stacks.map((s) => s.id), CUSTOM_CHIPS, NO_CHIPS];
  const chipValue = chipOptions.includes(chipChoice) ? chipChoice : NO_CHIPS;
  const stack = stacks.find((s) => s.id === chipValue);
  const chipName = (c: string) =>
    c === PRESET_CHIPS
      ? "Preset's chips"
      : c === CUSTOM_CHIPS
        ? 'Build a custom stack'
        : c === NO_CHIPS
          ? "Don't track chips"
          : (stacks.find((s) => s.id === c)?.name ?? '');

  /** The custom stack's chips, or null after showing what's wrong with it. */
  function customChips(): PokerChip[] | null {
    if (customRows.length === 0) {
      setChipProblem({ index: null, text: 'Add at least one chip colour.' });
      return null;
    }
    const r = chipsFromRows(customRows);
    if (!r.ok) {
      setChipProblem({
        index: r.index,
        text: r.error === 'chip_value' ? 'Give this chip a value above zero.' : 'Use a whole number of chips (up to 10,000).',
      });
      return null;
    }
    if (customName.trim().length > 40) {
      setChipProblem({ index: null, text: 'Keep the stack name to 40 characters.' });
      return null;
    }
    setChipProblem(null);
    return r.chips;
  }

  /** The settings to send: none (the preset's are used as they are) unless other chips replace the preset's. */
  function sessionSettings(custom: PokerChip[] | null): PokerSettings | undefined {
    const base = (chosen?.settings as PokerSettings | undefined) ?? {};
    if (custom) return withChips(base, custom);
    if (stack) return withChips(base, stack.chips);
    if (chipValue === NO_CHIPS && presetChips.length > 0) {
      const rest = { ...base };
      delete rest.chips;
      return rest;
    }
    return undefined;
  }

  async function start() {
    const poker = game === 'poker_cash';
    const custom = poker && chipValue === CUSTOM_CHIPS ? customChips() : null;
    if (poker && chipValue === CUSTOM_CHIPS && !custom) return;
    setBusy(true);
    try {
      // A named custom stack is saved to your chip stacks too.
      if (custom && customName.trim()) await saveChipStack(null, customName.trim(), custom);
      const settings = poker ? sessionSettings(custom) : undefined;
      const session = await startSession(group.id, {
        gameKind: game,
        presetId: chosen?.id,
        moneyMode,
        ...(settings ? { settings: settings as Json } : {}),
      });
      router.replace(`/session/${session.id}`);
    } catch (e) {
      Alert.alert("Couldn't start a session", startErrorText(toApiError(e).code));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen scroll>
      <Chips
        label="Game"
        options={games.map((g) => g.key)}
        value={game}
        onChange={(g) => {
          setGame(g);
          setPresetId(NO_PRESET);
        }}
        format={(k) => games.find((g) => g.key === k)?.label ?? k}
      />
      {gamePresets.length > 0 ? (
        <Chips
          label="Preset"
          options={[...gamePresets.map((p) => p.id), NO_PRESET]}
          value={chosen ? chosen.id : NO_PRESET}
          onChange={(pid) => {
            setPresetId(pid);
            const preset = gamePresets.find((p) => p.id === pid);
            setMoneyMode(preset ? (preset.money_mode as MoneyMode) : 'bank');
            setChipChoice(chipsOf(preset?.settings as PokerSettings | undefined).length > 0 ? PRESET_CHIPS : NO_CHIPS);
          }}
          format={(pid) => (pid === NO_PRESET ? 'No preset' : (gamePresets.find((p) => p.id === pid)?.name ?? ''))}
        />
      ) : game === 'poker_cash' ? (
        <Body muted>No presets yet. Save your usual stakes under Presets in the menu.</Body>
      ) : null}
      {chosen && game === 'poker_cash' ? (
        <Text style={styles.detail}>{describePokerSettings(chosen.settings as PokerSettings, group.currency)}</Text>
      ) : null}
      {game === 'poker_cash' ? (
        <>
          <Chips label="Chips" options={chipOptions} value={chipValue} onChange={setChipChoice} format={chipName} />
          {stack ? <Text style={styles.detail}>{describeChips(stack.chips, group.currency)}</Text> : null}
          {chipValue === CUSTOM_CHIPS ? (
            <>
              <Text style={styles.detail}>Set what each colour is worth, and how many of each a standard buy-in gets.</Text>
              <ChipRowsEditor
                rows={customRows}
                onChange={setCustomRows}
                errorFor={(i) => (chipProblem?.index === i ? chipProblem.text : null)}
              />
              <TextField
                label="Save as (optional)"
                value={customName}
                onChangeText={setCustomName}
                placeholder="Name it to keep it in your chip stacks"
              />
              {chipProblem && chipProblem.index === null ? <Text style={styles.error}>{chipProblem.text}</Text> : null}
            </>
          ) : null}
          {chipValue === NO_CHIPS ? <Text style={styles.detail}>Buy-ins and cash-outs are typed in as amounts.</Text> : null}
        </>
      ) : null}
      <Chips label="Money" options={MONEY_MODES} value={moneyMode} onChange={setMoneyMode} format={moneyModeLabel} fill />
      <Text style={styles.detail}>
        {moneyMode === 'bank'
          ? 'Everyone pays the bank up front and the bank pays out the cash-outs.'
          : "No bank: when the session ends, the app shows who pays who, in the fewest payments."}
      </Text>
      <Button title="Start session" onPress={start} busy={busy} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  detail: { color: colors.muted, fontSize: 15 },
  error: { color: colors.danger, fontSize: 14 },
});
