import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';

import { getGroup } from '../../api/groups';
import { listPresets } from '../../api/presets';
import { toApiError } from '../../api/rpc';
import { startSession } from '../../api/sessions';
import type { GamePreset } from '../../api/types';
import { describePokerSettings, type PokerSettings } from '../../games/poker_cash/settings';
import { allGames } from '../../games/registry';
import type { GameKind } from '../../games/types';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Chips } from '../../ui/Chips';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { colors } from '../../ui/theme';
import { Body } from '../../ui/Title';

/** The "no preset" choice in the preset picker. */
export const NO_PRESET = 'none';

/** Starting-session error codes, in words. */
export function startErrorText(code: string): string {
  switch (code) {
    case 'already_in_live_session':
      return "You're already in a live session. Cash out (or leave, for flips) there first.";
    case 'not_allowed':
      return 'In this group, only the owner and admins can start sessions.';
    default:
      return 'Check your connection and try again.';
  }
}

/** Pick the game (poker or flips), then for poker a preset or none, then start. */
export function NewSessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useAsync(async () => {
    const [group, presets] = await Promise.all([getGroup(id), listPresets(id)]);
    return { group, presets };
  }, [id]);
  const games = allGames();
  const [game, setGame] = useState<GameKind>(games[0].key);
  const [presetId, setPresetId] = useState<string>(NO_PRESET);
  const [busy, setBusy] = useState(false);

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) return <ErrorView onRetry={state.reload} />;

  const { group, presets } = state.data;
  const gamePresets = presets.filter((p) => p.game_kind === game);
  const chosen: GamePreset | undefined = gamePresets.find((p) => p.id === presetId);

  async function start() {
    setBusy(true);
    try {
      const session = await startSession(group.id, { gameKind: game, presetId: chosen?.id });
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
          onChange={setPresetId}
          format={(pid) => (pid === NO_PRESET ? 'No preset' : (gamePresets.find((p) => p.id === pid)?.name ?? ''))}
        />
      ) : game === 'poker_cash' ? (
        <Body muted>No presets yet. Save your usual stakes under Game presets on the group page.</Body>
      ) : null}
      {chosen && game === 'poker_cash' ? (
        <Text style={styles.detail}>{describePokerSettings(chosen.settings as PokerSettings, group.currency)}</Text>
      ) : null}
      {game === 'flips' ? <Body muted>Heads-up flips between players. No buy-ins or cash-outs.</Body> : null}
      <Button title="Start session" onPress={start} busy={busy} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  detail: { color: colors.muted, fontSize: 15 },
});
