import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Json } from '../../api/database.types';
import { getGroup } from '../../api/groups';
import { toApiError } from '../../api/rpc';
import { getLastSetup, startSession, type LastSetup } from '../../api/sessions';
import { getGame, liveGames, loggedGames } from '../../games/registry';
import { useAsync } from '../../lib/useAsync';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Screen } from '../../ui/Screen';
import { colors, radius, space } from '../../ui/theme';
import { SegmentedTabs } from '../../ui/SegmentedTabs';
import { HOST_SEATS, hostSeatLabel, startErrorText, type HostSeat } from '../sessions/NewSessionScreen';

export interface StartGameOption {
  key: string;
  title: string;
  icon: string | null;
  /** Live: played as a session with a clock. Logged: entered after the fact. */
  live: boolean;
  route: (groupId: string) => string;
}

/** What Start a game offers: each game played live, then each game that's logged afterwards. */
export function startGameOptions(): StartGameOption[] {
  return [
    ...liveGames().map((g) => ({
      key: `live:${g.key}`,
      title: g.label,
      icon: g.icon ?? null,
      live: true,
      route: (id: string) => `/group/${id}/start/session?game=${g.key}`,
    })),
    ...loggedGames().map((g) => ({
      key: `log:${g.key}`,
      title: g.logEntry?.screenTitle ?? g.label,
      icon: g.icon ?? null,
      live: false,
      route: (id: string) => `/group/${id}/start/log/${g.key}`,
    })),
  ];
}

/** What "Same as last time" will start: the preset's name or the game, then its stakes and how money works. */
export function lastSetupLines(last: LastSetup, currency: string): { title: string; detail: string } {
  const game = getGame(last.gameKind);
  const stakes = game.describeSettings?.(last.settings, currency);
  return {
    title: last.presetName ?? game.label,
    detail: [stakes, last.moneyMode === 'settle' ? 'Settle up' : 'Bank'].filter(Boolean).join(' · '),
  };
}

/**
 * The Start a game page (route /group/<id>/start), laid out like the Game type sheet on
 * Stats: one row per game, and tapping one goes straight on to setting it up. Above
 * them, "Same as last time" starts a session with the group's last setup in one tap.
 */
export function StartGameScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [busy, setBusy] = useState(false);
  const [seat, setSeat] = useState<HostSeat>('playing');
  // A shortcut, so the page works without it: nothing shows until (or unless) it loads.
  const last = useAsync(async () => {
    const [group, found] = await Promise.all([getGroup(id), getLastSetup(id)]);
    const next = found && getGame(found.gameKind).settingsForNext;
    const setup = found && next ? { ...found, settings: next(found.settings) as Json } : found;
    return setup ? { setup, ...lastSetupLines(setup, group.currency) } : null;
  }, [id]).data;

  async function startAgain(setup: LastSetup) {
    setBusy(true);
    try {
      const session = await startSession(id, {
        gameKind: setup.gameKind,
        settings: setup.settings,
        moneyMode: setup.moneyMode,
        ...(setup.presetId ? { presetId: setup.presetId } : {}),
        ...(seat === 'hosting' ? { playing: false } : {}),
      });
      router.replace(`/session/${session.id}`);
    } catch (e) {
      Alert.alert("Couldn't start a session", startErrorText(toApiError(e).code));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen scroll footer={<Button title="Cancel" variant="secondary" onPress={() => router.back()} />}>
      {last ? (
        <View style={styles.again}>
          <Text style={styles.againLabel}>Same as last time</Text>
          <Text style={styles.title}>{last.title}</Text>
          <Text style={styles.detail}>{last.detail}</Text>
          <SegmentedTabs<HostSeat> label="Are you playing?" tabs={HOST_SEATS} value={seat} onChange={setSeat} format={hostSeatLabel} />
          <Button title="Start now" onPress={() => void startAgain(last.setup)} busy={busy} />
        </View>
      ) : null}
      {startGameOptions().map((o) => (
        <Pressable
          key={o.key}
          accessibilityRole="button"
          accessibilityLabel={o.title}
          onPress={() => router.push(o.route(id))}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          {o.icon ? <Text style={styles.icon}>{o.icon}</Text> : null}
          <Text style={styles.rowTitle}>{o.title}</Text>
          <Badge title={o.live ? 'Live' : 'Log it'} tone={o.live ? 'live' : 'muted'} />
          <Text style={styles.chev}>›</Text>
        </Pressable>
      ))}
      <View />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  again: {
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  againLabel: { color: colors.accent, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  title: { color: colors.text, fontSize: 18, fontWeight: '700' },
  detail: { color: colors.muted, fontSize: 14 },
  icon: { fontSize: 24, color: colors.accent, width: 28, textAlign: 'center' },
  rowTitle: { flex: 1, color: colors.text, fontSize: 17, fontWeight: '700' },
  chev: { color: colors.muted, fontSize: 22 },
  pressed: { opacity: 0.6 },
});
