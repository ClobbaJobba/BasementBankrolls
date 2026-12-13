import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { endSession, gamesForSession, joinSession } from '../../api/sessions';
import { toApiError } from '../../api/rpc';
import { getGame } from '../../games/registry';
import type { SessionView } from '../../games/types';
import { useAuth } from '../../lib/auth';
import { formatMoney } from '../../lib/money';
import { Button } from '../../ui/Button';
import { Card, Row, SectionTitle } from '../../ui/Card';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { colors, space } from '../../ui/theme';
import { endErrorMessage } from './messages';
import { resultsByPlayer } from './sessionResults';
import { useLiveSession } from './useLiveSession';

/** A live (or ended) session: the timer, then each game's panel (poker, then side games like flips). */
export function SessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const live = useLiveSession(id);
  const [joining, setJoining] = useState(false);
  const [ending, setEnding] = useState(false);

  if (!live.data) return live.error ? <ErrorView onRetry={live.refresh} /> : <Loading />;

  const { session, players, gameData, currency } = live.data;
  const me = players.find((p) => p.user_id === profile?.id) ?? null;
  const isOwner = session.owner_id === profile?.id;
  const isLive = session.status === 'live';
  const view: SessionView = { session, players, gameData, currency, me, isOwner, refresh: live.refresh };

  async function join() {
    setJoining(true);
    try {
      await joinSession(session.id);
      await live.refresh();
    } catch (e) {
      const code = toApiError(e).code;
      Alert.alert(
        "Couldn't join",
        code === 'already_in_live_session'
          ? "You're already playing in another session. Submit your chip stack there first."
          : code === 'session_ended'
            ? 'This session has ended.'
            : 'Check your connection and try again.',
      );
    } finally {
      setJoining(false);
    }
  }

  async function end(confirmMismatch = false) {
    setEnding(true);
    try {
      await endSession(session.id, confirmMismatch);
      await live.refresh();
    } catch (e) {
      const err = toApiError(e);
      if (err.code === 'ledger_mismatch') {
        const diff = Number(err.detail ?? 0);
        Alert.alert(
          "The numbers don't add up",
          `Chip stacks are ${formatMoney(Math.abs(diff), currency)} ${diff > 0 ? 'more' : 'less'} than the buy-ins. End the session anyway?`,
          [
            { text: 'Fix numbers', style: 'cancel' },
            { text: 'End anyway', style: 'destructive', onPress: () => void end(true) },
          ],
        );
      } else {
        Alert.alert("Couldn't end the session", endErrorMessage(err.code, err.detail));
      }
    } finally {
      setEnding(false);
    }
  }

  function confirmEnd() {
    Alert.alert('End this session?', "Everyone's results will be saved to their stats. You can still fix numbers afterwards.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'End session', onPress: () => void end() },
    ]);
  }

  const money = (c: number) => formatMoney(c, currency, { sign: true });

  return (
    <Screen scroll>
      <Stack.Screen options={{ title: isLive ? 'Live session' : 'Session', headerShown: true }} />
      <View style={styles.timerBox} accessibilityLabel={`Session time ${live.elapsed}`}>
        <Text style={styles.timer}>{live.elapsed}</Text>
        <Text style={styles.timerLabel}>{isLive ? 'playing' : 'ended'}</Text>
      </View>
      {isLive && !me ? <Button title="Join this session" onPress={join} busy={joining} /> : null}
      {!isLive && live.data.results.length > 0 ? (
        <>
          <SectionTitle>Results</SectionTitle>
          <Card>
            {resultsByPlayer(players, live.data.results).map((line) => (
              <Row
                key={line.player.id}
                left={line.player.display_name}
                sub={Object.entries(line.byGame)
                  .map(([kind, cents]) => `${getGame(kind).label} ${money(cents)}`)
                  .join(' · ')}
                right={money(line.total)}
              />
            ))}
          </Card>
        </>
      ) : null}
      {gamesForSession(session).map((game) =>
        game.Panel ? <game.Panel key={game.key} {...view} /> : null,
      )}
      {isLive && isOwner ? <Button title="End session" variant="danger" onPress={confirmEnd} busy={ending} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  timerBox: { alignItems: 'center', paddingVertical: space.md },
  timer: { color: colors.accent, fontSize: 56, fontWeight: '800', fontVariant: ['tabular-nums'] },
  timerLabel: { color: colors.muted, fontSize: 14, textTransform: 'uppercase', letterSpacing: 1 },
});
