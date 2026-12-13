import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActionSheetIOS, Alert, StyleSheet, Text, View } from 'react-native';

import { getMyGroupRole } from '../../api/groups';
import { setHiddenFromProfile } from '../../api/people';
import {
  endSession,
  gamesForSession,
  joinSession,
  renameSession,
  setGroupLog,
  setMyLog,
  transferSessionOwner,
} from '../../api/sessions';
import { toApiError } from '../../api/rpc';
import { getGame } from '../../games/registry';
import type { SessionView } from '../../games/types';
import { useAuth } from '../../lib/auth';
import { formatMoney } from '../../lib/money';
import { sessionTitle } from '../../lib/sessionTitle';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Card, Row, SectionTitle } from '../../ui/Card';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { colors, space } from '../../ui/theme';
import { LogEditor } from './LogEditor';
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
  const groupId = live.data?.session.group_id;
  const myRole = useAsync(async () => (groupId ? getMyGroupRole(groupId) : null), [groupId]);

  if (!live.data) return live.error ? <ErrorView onRetry={live.refresh} /> : <Loading />;

  const { session, players, gameData, currency, fallbackName } = live.data;
  const title = sessionTitle(session, fallbackName);
  const logsOpen = isLogWindowOpen(session);
  const me = players.find((p) => p.user_id === profile?.id) ?? null;
  const isOwner = session.owner_id === profile?.id;
  const isLive = session.status === 'live';
  const canHandOver = isLive && (isOwner || myRole.data === 'owner' || myRole.data === 'admin');
  const candidates = players.filter((p) => p.is_live && p.user_id && p.user_id !== session.owner_id);
  const ownerName = players.find((p) => p.user_id === session.owner_id)?.display_name;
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

  /** Lets the owner (or a group owner/admin) give the session to someone still playing. */
  function handOver() {
    if (candidates.length === 0) {
      Alert.alert('Nobody to hand over to', 'Only players who are still playing (no chip stack yet) can run the session.');
      return;
    }
    const options = [...candidates.map((p) => p.display_name), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Who runs the session now?', message: 'They can edit anyone\'s numbers and end the session.', options, cancelButtonIndex: candidates.length },
      (index) => {
        const next = candidates[index];
        if (!next?.user_id) return;
        transferSessionOwner(session.id, next.user_id).then(live.refresh, (e: unknown) =>
          Alert.alert(
            "Couldn't hand over the session",
            toApiError(e).code === 'invalid_new_owner'
              ? `${next.display_name} has cashed out or left the group. Pick someone still playing.`
              : 'Check your connection and try again.',
          ),
        );
      },
    );
  }

  function rename() {
    Alert.prompt(
      'Name this session',
      'Leave it blank to use the automatic name.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Save',
          onPress: (name?: string) =>
            void renameSession(session.id, name ?? '').then(live.refresh, () =>
              Alert.alert("Couldn't rename the session", 'Check your connection and try again.'),
            ),
        },
      ],
      'plain-text',
      session.name ?? '',
    );
  }

  const money = (c: number) => formatMoney(c, currency, { sign: true });

  return (
    <Screen scroll>
      <Stack.Screen options={{ title, headerShown: true }} />
      <View style={styles.timerBox} accessibilityLabel={`Session time ${live.elapsed}`}>
        <Text style={styles.timer}>{live.elapsed}</Text>
        <Text style={styles.timerLabel}>{isLive ? 'playing' : 'ended'}</Text>
      </View>
      {isLive && ownerName ? <Text style={styles.ownerLine}>{`Run by ${isOwner ? 'you' : ownerName}`}</Text> : null}
      {isLive && isOwner && me && !me.is_live ? (
        <Text style={styles.hint}>{"You've cashed out. Hand the session to someone still playing so they can end it."}</Text>
      ) : null}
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
      {isOwner ? <Button title="Rename session" variant="secondary" onPress={rename} /> : null}
      {isOwner && logsOpen ? (
        <LogEditor
          key={`group:${session.group_log ?? ''}`}
          label="Group log"
          placeholder="How did the night go? This goes on the feed with the results."
          initial={session.group_log}
          onSave={(t) => setGroupLog(session.id, t).then(live.refresh)}
        />
      ) : session.group_log ? (
        <Text style={styles.log}>{session.group_log}</Text>
      ) : null}
      {me && logsOpen ? (
        <LogEditor
          key={`me:${me.log ?? ''}`}
          label="Your log"
          placeholder="Your own notes from the night (shown with your result)."
          initial={me.log}
          onSave={(t) => setMyLog(session.id, t).then(live.refresh)}
        />
      ) : null}
      {!isLive && me ? (
        <Button
          title={me.hidden_from_profile ? 'Show on my profile' : 'Hide from my profile'}
          variant="secondary"
          onPress={() =>
            void setHiddenFromProfile(session.id, !me.hidden_from_profile).then(live.refresh, () =>
              Alert.alert("Couldn't change that", 'Check your connection and try again.'),
            )
          }
        />
      ) : null}
      {!isLive && me?.hidden_from_profile ? (
        <Text style={styles.ownerLine}>Hidden from your followers. Friends and group members still see it.</Text>
      ) : null}
      {canHandOver ? <Button title="Hand over session" variant="secondary" onPress={handOver} /> : null}
      {isLive && isOwner ? <Button title="End session" variant="danger" onPress={confirmEnd} busy={ending} /> : null}
    </Screen>
  );
}

const LOG_HOURS = 48;

/** Logs can be written while the session runs and for 48 hours after it ends. */
function isLogWindowOpen(session: { status: string; ended_at: string | null }, now = Date.now()): boolean {
  if (session.status === 'live' || !session.ended_at) return true;
  return now - new Date(session.ended_at).getTime() < LOG_HOURS * 3_600_000;
}

const styles = StyleSheet.create({
  timerBox: { alignItems: 'center', paddingVertical: space.md },
  timer: { color: colors.accent, fontSize: 56, fontWeight: '800', fontVariant: ['tabular-nums'] },
  log: { color: colors.text, fontStyle: 'italic' },
  ownerLine: { color: colors.muted, textAlign: 'center' },
  hint: { color: colors.accent, textAlign: 'center' },
  timerLabel: { color: colors.muted, fontSize: 14, textTransform: 'uppercase', letterSpacing: 1 },
});
