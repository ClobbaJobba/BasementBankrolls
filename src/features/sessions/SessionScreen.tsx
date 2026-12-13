import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActionSheetIOS, Alert, StyleSheet, Text, View } from 'react-native';

import { getMyGroupRole } from '../../api/groups';
import { setHiddenFromProfile } from '../../api/people';
import { removePhotoFiles } from '../../api/photos';
import {
  deleteSession,
  endSession,
  gamesForSession,
  joinSession,
  renameSession,
  setMyLog,
  transferSessionOwner,
} from '../../api/sessions';
import { toApiError } from '../../api/rpc';
import type { SessionView } from '../../games/types';
import { useAuth } from '../../lib/auth';
import { sessionTitle } from '../../lib/sessionTitle';
import { formatSessionTimes } from '../../lib/time';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { colors, space } from '../../ui/theme';
import { LogEditor } from './LogEditor';
import { SessionPhotos } from './SessionPhotos';
import { endErrorMessage } from './messages';
import { useLiveSession } from './useLiveSession';

/** A live (or ended) session: the timer, then the panel for the session's game (poker or flips). */
export function SessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const live = useLiveSession(id);
  const [joining, setJoining] = useState(false);
  const [ending, setEnding] = useState(false);
  const groupId = live.data?.session.group_id;
  const myRole = useAsync(async () => (groupId ? getMyGroupRole(groupId) : null), [groupId]);

  if (!live.data) return live.error ? <ErrorView onRetry={live.refresh} /> : <Loading />;
  // Personal logs open in their own editor.
  if (live.data.isPersonal) return <Redirect href={`/log/${live.data.session.id}`} />;

  const { session, players, gameData, currency, fallbackName } = live.data;
  const title = sessionTitle(session, fallbackName);
  const me = players.find((p) => p.user_id === profile?.id) ?? null;
  const isOwner = session.owner_id === profile?.id;
  const isLive = session.status === 'live';
  const canHandOver = isLive && (isOwner || myRole.data === 'owner' || myRole.data === 'admin');
  // The person who made the session (even after handing it over) or the group owner,
  // once the session has ended.
  const canDelete = !isLive && (session.created_by === profile?.id || myRole.data === 'owner');
  // Your note and photos come after you've played: once you cash out (or leave, for
  // flips), or once the session ends.
  const canPost = !!me && (!me.is_live || !isLive);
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
          ? "You're already in another live session. Cash out (or leave, for flips) there first."
          : code === 'session_ended'
            ? 'This session has ended.'
            : 'Check your connection and try again.',
      );
    } finally {
      setJoining(false);
    }
  }

  async function end(name: string) {
    setEnding(true);
    try {
      if (name !== (session.name ?? '')) await renameSession(session.id, name);
      await endSession(session.id);
      await live.refresh();
    } catch (e) {
      const err = toApiError(e);
      Alert.alert("Can't end the session yet", endErrorMessage(err.code, err.detail, currency));
    } finally {
      setEnding(false);
    }
  }

  /** Ending asks the host to name the session; the name goes on everyone's posts. */
  function confirmEnd(problem?: string) {
    Alert.prompt(
      'Name this session to end it',
      problem ?? "Everyone's results are saved to their stats, and the name goes on the posts.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'End session',
          onPress: (value?: string) => {
            const name = (value ?? '').trim();
            if (!name) confirmEnd('Give the session a name first.');
            else void end(name);
          },
        },
      ],
      'plain-text',
      session.name ?? '',
    );
  }

  /** Lets the owner (or a group owner/admin) give the session to someone still playing. */
  function handOver() {
    if (candidates.length === 0) {
      Alert.alert('Nobody to hand over to', 'Only players who are still playing (not cashed out) can run the session.');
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

  function confirmDelete() {
    Alert.alert(
      'Delete this session?',
      "Everyone's buy-ins, cash-outs, logs and photos for it are removed, and it comes off the stats and the feed. This can't be undone.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete session',
          style: 'destructive',
          onPress: async () => {
            try {
              await removePhotoFiles(await deleteSession(session.id));
              router.back();
            } catch {
              Alert.alert(
                "Couldn't delete the session",
                'Only the person who made it, or the group owner, can delete it, once it has ended.',
              );
            }
          },
        },
      ],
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

  return (
    <Screen scroll>
      <Stack.Screen options={{ title, headerShown: true }} />
      <View style={styles.timerBox} accessibilityLabel={`Session time ${live.elapsed}`}>
        <Text style={styles.timer}>{live.elapsed}</Text>
        <Text style={styles.timerLabel}>{isLive ? 'playing' : 'ended'}</Text>
        <Text style={styles.timerLabel}>{formatSessionTimes(session.started_at, session.ended_at)}</Text>
      </View>
      {isLive && ownerName ? <Text style={styles.ownerLine}>{`Run by ${isOwner ? 'you' : ownerName}`}</Text> : null}
      {isLive && isOwner && me && !me.is_live ? (
        <Text style={styles.hint}>{"You've cashed out. Hand the session to someone still playing so they can end it."}</Text>
      ) : null}
      {isLive && !me ? <Button title="Join this session" onPress={join} busy={joining} /> : null}
      {gamesForSession(session).map((game) =>
        game.Panel ? <game.Panel key={game.key} {...view} /> : null,
      )}
      {isOwner ? <Button title="Rename session" variant="secondary" onPress={rename} /> : null}
      {canPost && me ? (
        <LogEditor
          key={`me:${session.id}`}
          label="Your log"
          placeholder="Your notes from the night. They go on the feed with your result."
          initial={me.log}
          onSave={(t) => setMyLog(session.id, t)}
        />
      ) : null}
      <SessionPhotos sessionId={session.id} players={players} myUserId={profile?.id ?? null} isHost={isOwner} canAdd={canPost} />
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
      {isLive && isOwner ? <Button title="End session" variant="danger" onPress={() => confirmEnd()} busy={ending} /> : null}
      {canDelete ? <Button title="Delete session" variant="danger" onPress={confirmDelete} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  timerBox: { alignItems: 'center', paddingVertical: space.md },
  timer: { color: colors.accent, fontSize: 56, fontWeight: '800', fontVariant: ['tabular-nums'] },
  log: { color: colors.text, fontStyle: 'italic' },
  ownerLine: { color: colors.muted, textAlign: 'center' },
  hint: { color: colors.accent, textAlign: 'center' },
  timerLabel: { color: colors.muted, fontSize: 14, textTransform: 'uppercase', letterSpacing: 1 },
});
