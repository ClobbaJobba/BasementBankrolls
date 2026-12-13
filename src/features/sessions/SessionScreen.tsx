import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { gamesForSession, joinSession } from '../../api/sessions';
import { toApiError } from '../../api/rpc';
import type { SessionView } from '../../games/types';
import { useAuth } from '../../lib/auth';
import { Button } from '../../ui/Button';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { colors, space } from '../../ui/theme';
import { useLiveSession } from './useLiveSession';

/** A live (or ended) session: the timer, then each game's panel (poker, then side games like flips). */
export function SessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const live = useLiveSession(id);
  const [joining, setJoining] = useState(false);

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

  return (
    <Screen scroll>
      <Stack.Screen options={{ title: isLive ? 'Live session' : 'Session', headerShown: true }} />
      <View style={styles.timerBox} accessibilityLabel={`Session time ${live.elapsed}`}>
        <Text style={styles.timer}>{live.elapsed}</Text>
        <Text style={styles.timerLabel}>{isLive ? 'playing' : 'ended'}</Text>
      </View>
      {isLive && !me ? <Button title="Join this session" onPress={join} busy={joining} /> : null}
      {gamesForSession(session).map((game) =>
        game.Panel ? <game.Panel key={game.key} {...view} /> : null,
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  timerBox: { alignItems: 'center', paddingVertical: space.md },
  timer: { color: colors.accent, fontSize: 56, fontWeight: '800', fontVariant: ['tabular-nums'] },
  timerLabel: { color: colors.muted, fontSize: 14, textTransform: 'uppercase', letterSpacing: 1 },
});
