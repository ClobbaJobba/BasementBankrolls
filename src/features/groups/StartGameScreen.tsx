import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { getGroup } from '../../api/groups';
import { listGameNights, scheduleGame, type GameNight } from '../../api/nights';
import { toApiError } from '../../api/rpc';
import { getLastSetup, startSession, type LastSetup } from '../../api/sessions';
import { getGame, liveGames, loggedGames } from '../../games/registry';
import { useAsync } from '../../lib/useAsync';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { SectionTitle } from '../../ui/Card';
import { HeaderTextButton } from '../../ui/HeaderTextButton';
import { Screen } from '../../ui/Screen';
import { SegmentedTabs } from '../../ui/SegmentedTabs';
import { Loading } from '../../ui/StateViews';
import { colors, radius, space } from '../../ui/theme';
import { startNight } from '../nights/actions';
import { NightForm } from '../nights/NightForm';
import { isToday, nightDay, nightTime, seatedCount } from '../nights/nightText';
import { HOST_SEATS, hostSeatLabel, startErrorText, type HostSeat } from '../sessions/NewSessionScreen';

export interface StartGameOption {
  key: string;
  title: string;
  icon: string | null;
  /** Live: played as a session with a clock. Logged: entered after the fact. */
  live: boolean;
  route: (groupId: string) => string;
}

/** What New game offers under Now: each game played live, then each game that's logged afterwards. */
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

type When = 'now' | 'later';
const WHENS: readonly When[] = ['now', 'later'];

/**
 * New game (route /group/<id>/start), with Now or Later at the top. Later is the form that
 * schedules a game night (`?when=later` opens on it).
 */
export function StartGameScreen() {
  const { id, when: whenParam } = useLocalSearchParams<{ id: string; when?: string }>();
  const [when, setWhen] = useState<When>(whenParam === 'later' ? 'later' : 'now');
  const header = (
    <>
      <Stack.Screen options={{ headerLeft: () => <HeaderTextButton title="Cancel" onPress={() => router.back()} /> }} />
      <SegmentedTabs<When> label="When" tabs={WHENS} value={when} onChange={setWhen} format={(w) => (w === 'now' ? 'Now' : 'Later')} />
    </>
  );
  if (when === 'later') {
    return (
      <NightForm
        groupId={id}
        header={header}
        submitTitle="Schedule game"
        onSave={async (input) => {
          router.replace(`/night/${await scheduleGame(id, input)}`);
        }}
      />
    );
  }
  return <StartNow id={id} header={header} />;
}

/**
 * Playing right away: "Same as last time" starts a session with the group's last setup in
 * one tap, and under it is one row per game, going straight on to setting it up. If the group
 * has a game scheduled today it asks about that one first, so there aren't two.
 */
function StartNow({ id, header }: { id: string; header: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [separate, setSeparate] = useState(false);
  const nights = useAsync(() => listGameNights(id), [id]);
  const today = separate ? undefined : nights.data?.find((n) => isToday(n.startsAt, new Date()));
  const [seat, setSeat] = useState<HostSeat>('playing');
  // A shortcut, so the page works without it: nothing shows until (or unless) it loads.
  const last = useAsync(async () => {
    const [group, setup] = await Promise.all([getGroup(id), getLastSetup(id)]);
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

  // Wait for the answer, so the page doesn't change under a tap. An error counts as none.
  if (nights.loading && !nights.data) return <Screen header={header}><Loading /></Screen>;
  if (today) return <Screen scroll header={header}><TodayCard night={today} onSeparate={() => setSeparate(true)} /></Screen>;

  return (
    <Screen scroll header={header}>
      {last ? (
        <View style={styles.again}>
          <Text style={styles.againLabel}>Same as last time</Text>
          <Text style={styles.title}>{last.title}</Text>
          <Text style={styles.detail}>{last.detail}</Text>
          <SegmentedTabs<HostSeat> label="Are you playing?" tabs={HOST_SEATS} value={seat} onChange={setSeat} format={hostSeatLabel} />
          <Button title="Start now" onPress={() => void startAgain(last.setup)} busy={busy} />
        </View>
      ) : null}
      {last ? <SectionTitle>Or set up a new one</SectionTitle> : null}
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
    </Screen>
  );
}

/** "You have a game tonight": start that one, with its people and setup, or carry on with a separate one. */
function TodayCard({ night, onSeparate }: { night: GameNight; onSeparate(): void }) {
  const [busy, setBusy] = useState(false);
  const day = nightDay(night.startsAt, new Date()).toLowerCase();
  const seated = seatedCount(night);
  return (
    <View style={styles.again}>
      <Text style={styles.title}>{`You have a game ${day}`}</Text>
      <Text style={styles.detail}>
        {`${night.groupName} is set for ${nightTime(night.startsAt)} with ${seated} ${seated === 1 ? 'person' : 'people'} in.${night.canManage ? ' Starting it brings them and the setup with it.' : ''}`}
      </Text>
      {night.canManage ? (
        <Button title={day === 'tonight' ? "Start tonight's game" : "Start today's game"} busy={busy} onPress={() => startNight(night, setBusy, true)} />
      ) : (
        <Button title="See that game" onPress={() => router.replace(`/night/${night.id}`)} />
      )}
      <Button title="Start a separate game" variant="secondary" onPress={onSeparate} />
    </View>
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
