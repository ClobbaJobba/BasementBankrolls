import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Alert } from 'react-native';

import { getGroup } from '../../api/groups';
import { listGameNights, type GameNight } from '../../api/nights';
import { toApiError } from '../../api/rpc';
import { getLastSetup, startSession, type LastSetup } from '../../api/sessions';
import { getGame, liveGames, loggedGames } from '../../games/registry';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { HeaderTextButton } from '../../ui/HeaderTextButton';
import { Screen } from '../../ui/Screen';
import { SegmentedTabs } from '../../ui/SegmentedTabs';
import { Loading } from '../../ui/StateViews';
import { startNight } from '../nights/actions';
import { isToday, nightDay, nightTime, seatedCount } from '../nights/nightText';
import { newPlan, planParam } from '../nights/plan';
import { PlanFields } from '../nights/PlanFields';
import { planIsAhead, schedule } from '../nights/scheduleActions';
import { HOST_SEATS, hostSeatLabel, startErrorText, type HostSeat } from '../sessions/NewSessionScreen';
import { GameChoices, ReadyCard, type GameChoice } from './GameChoices';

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
 * New game (route /group/<id>/start), with Now or Later at the top (`?when=later` opens on
 * Later). Both offer the same choices; Later asks when and where first.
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
  if (when === 'later') return <StartLater id={id} header={header} />;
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
  const last = useLastSetup(id);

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
        <ReadyCard label="Same as last time" title={last.title} detail={last.detail}>
          <SegmentedTabs<HostSeat> label="Are you playing?" tabs={HOST_SEATS} value={seat} onChange={setSeat} format={hostSeatLabel} />
          <Button title="Start now" onPress={() => void startAgain(last.setup)} busy={busy} />
        </ReadyCard>
      ) : null}
      <GameChoices
        heading={last ? 'Or set up a new one' : null}
        choices={startGameOptions().map((o) => ({ ...o, badge: { title: o.live ? 'Live' : 'Log it', tone: o.live ? 'live' : 'muted' }, onPress: () => router.push(o.route(id)) }))}
      />
    </Screen>
  );
}

/**
 * Scheduling a game: when and where, then the same choices as Now. "Same as last time"
 * schedules it in one tap, and a game's row goes on to its setup with the plan carried along.
 */
function StartLater({ id, header }: { id: string; header: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [seat, setSeat] = useState<HostSeat>('playing');
  const [plan, setPlan] = useState(() => newPlan(new Date()));
  const last = useLastSetup(id);

  async function scheduleAgain(setup: LastSetup) {
    setBusy(true);
    await schedule(id, plan, setup, seat === 'playing');
    setBusy(false);
  }

  return (
    <Screen scroll header={header}>
      <PlanFields plan={plan} onChange={(change) => setPlan((p) => ({ ...p, ...change }))} />
      {last ? (
        <ReadyCard label="Same as last time" title={last.title} detail={last.detail}>
          <SegmentedTabs<HostSeat> label="Are you playing?" tabs={HOST_SEATS} value={seat} onChange={setSeat} format={hostSeatLabel} />
          <Button title="Schedule it" onPress={() => void scheduleAgain(last.setup)} busy={busy} />
        </ReadyCard>
      ) : null}
      <GameChoices heading={last ? 'Or set up a new one' : 'Game'} choices={laterChoices((game) => planIsAhead(plan) && router.push(`/group/${id}/start/session?game=${game}&plan=${planParam(plan)}`))} />
    </Screen>
  );
}

/** The games that can be scheduled: the ones played live. */
export function laterChoices(onPick: (game: string) => void): GameChoice[] {
  return liveGames().map((g) => ({ key: g.key, title: g.label, icon: g.icon ?? null, badge: { title: 'Set up', tone: 'gold' }, onPress: () => onPick(g.key) }));
}

/** The group's last setup in words. A shortcut, so the page works without it: null until (or unless) it loads. */
function useLastSetup(groupId: string): { setup: LastSetup; title: string; detail: string } | null {
  return useAsync(async () => {
    const [group, setup] = await Promise.all([getGroup(groupId), getLastSetup(groupId)]);
    return setup ? { setup, ...lastSetupLines(setup, group.currency) } : null;
  }, [groupId]).data;
}

/** "You have a game tonight": start that one, with its people and setup, or carry on with a separate one. */
function TodayCard({ night, onSeparate }: { night: GameNight; onSeparate(): void }) {
  const [busy, setBusy] = useState(false);
  const day = nightDay(night.startsAt, new Date()).toLowerCase();
  const seated = seatedCount(night);
  return (
    <ReadyCard
      title={`You have a game ${day}`}
      detail={`${night.groupName} is set for ${nightTime(night.startsAt)} with ${seated} ${seated === 1 ? 'person' : 'people'} in.${night.canManage ? ' Starting it brings them and the setup with it.' : ''}`}
    >
      {night.canManage ? (
        <Button title={day === 'tonight' ? "Start tonight's game" : "Start today's game"} busy={busy} onPress={() => startNight(night, setBusy, true)} />
      ) : (
        <Button title="See that game" onPress={() => router.replace(`/night/${night.id}`)} />
      )}
      <Button title="Start a separate game" variant="secondary" onPress={onSeparate} />
    </ReadyCard>
  );
}
