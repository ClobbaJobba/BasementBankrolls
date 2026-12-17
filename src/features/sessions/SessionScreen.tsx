import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActionSheetIOS, Alert, StyleSheet, Text, View } from 'react-native';

import { getMyGroupRole } from '../../api/groups';
import { addGuestToSession, listMyGuests } from '../../api/guests';
import { removePhotoFiles } from '../../api/photos';
import {
  deleteSession,
  endSession,
  gamesForSession,
  joinSession,
  renameSession,
  setMyLog,
  setMyPostTitle,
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
import { recapFromSession, recapSubtitle } from '../recap/recap';
import { useRecapShare } from '../recap/RecapCard';
import { IconButton } from '../../ui/IconButton';
import { promptGuestName } from '../people/addGuestFlow';
import { LogEditor } from './LogEditor';
import { SessionPhotos } from './SessionPhotos';
import { SettleUpCard } from './SettleUpCard';
import { endErrorMessage } from './messages';
import { useLiveSession } from './useLiveSession';

/** A live (or ended) session: the timer, then the panel for the session's game. Logged games (flips) show no timer. */
export function SessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const live = useLiveSession(id);
  const [joining, setJoining] = useState(false);
  const [ending, setEnding] = useState(false);
  const groupId = live.data?.session.group_id;
  const myRole = useAsync(async () => (groupId ? getMyGroupRole(groupId) : null), [groupId]);
  // The recap card, once the session has ended: sent from the share icon in the top right.
  const recap =
    live.data && !live.data.isPersonal
      ? recapFromSession(live.data, gamesForSession(live.data.session).map((g) => g.key), live.data.results)
      : null;
  const recapHeader = {
    title: live.data ? sessionTitle(live.data.session, live.data.fallbackName) : '',
    subtitle: live.data ? recapSubtitle(live.data.groupName, live.data.session.started_at, live.data.session.ended_at) : '',
  };
  const recapShare = useRecapShare(recap, recapHeader, live.data?.currency ?? 'USD');

  if (!live.data) return live.error ? <ErrorView onRetry={live.refresh} /> : <Loading />;
  // Personal logs open in their own editor.
  if (live.data.isPersonal) return <Redirect href={`/log/${live.data.session.id}`} />;

  const { session, players, gameData, currency, fallbackName, results } = live.data;
  const title = sessionTitle(session, fallbackName);
  const me = players.find((p) => p.user_id === profile?.id) ?? null;
  const isOwner = session.owner_id === profile?.id;
  const isLive = session.status === 'live';
  const canHandOver = isLive && (isOwner || myRole.data === 'owner' || myRole.data === 'admin');
  // The person who made the session (even after handing it over) or the group owner,
  // once the session has ended.
  const loggedGame = gamesForSession(session).find((g) => g.liveSessions === false);
  // Whoever made it or the group owner, once it has ended. A logged game (a flip) can also
  // be deleted by group admins, the same people who can edit it.
  const canDelete =
    !isLive &&
    (session.created_by === profile?.id || myRole.data === 'owner' || (!!loggedGame && myRole.data === 'admin'));
  // What to call it on the Delete button: "session", or the logged game's name ("flip").
  const thing = loggedGame?.logEntry?.screenTitle.toLowerCase() ?? 'session';
  // Your note and photos are written on the cash-out screen (Your night), not here
  // (Lucas, 2026-12-14). Only a logged game (a flip) has no cash-out, so its page keeps them.
  const canPost = !!me && !!loggedGame;
  const candidates = players.filter((p) => p.is_live && p.user_id && p.user_id !== session.owner_id);
  const ownerName = players.find((p) => p.user_id === session.owner_id)?.display_name;
  const view: SessionView = {
    session,
    players,
    gameData,
    currency,
    me,
    isOwner,
    myUserId: profile?.id ?? null,
    groupRole: myRole.data ?? null,
    refresh: live.refresh,
  };
  // A game that's only logged after the fact (flips) has no timer, just its date.
  const logged = !!loggedGame;
  // No bank: losers pay winners directly, so the ended session lists who pays who.
  const settle = session.money_mode === 'settle' && !logged;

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
          ? "You're already in another live session. Cash out there first."
          : code === 'session_ended'
            ? 'This session has ended.'
            : 'Check your connection and try again.',
      );
    } finally {
      setJoining(false);
    }
  }

  /** The host seats a guest (someone without an account): one of the group's guests, or a new one. */
  async function addGuest() {
    let guests;
    try {
      guests = (await listMyGuests()).filter(
        (g) => g.groupId === session.group_id && !players.some((p) => p.guest_id === g.id),
      );
    } catch {
      Alert.alert("Couldn't load the group's guests", 'Check your connection and try again.');
      return;
    }
    const seat = async (guestId: string | null) => {
      if (!guestId) return;
      try {
        await addGuestToSession(session.id, guestId);
        await live.refresh();
      } catch (e) {
        Alert.alert(
          "Couldn't add the guest",
          toApiError(e).code === 'guest_in_live_session'
            ? "They're in another live session. Cash them out there first."
            : 'Check your connection and try again.',
        );
      }
    };
    const newGuest = () => void promptGuestName(session.group_id, live.data?.groupName ?? 'this group').then(seat);
    if (guests.length === 0) {
      newGuest();
      return;
    }
    const options = [...guests.map((g) => g.displayName), 'New guest…', 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Add a guest', message: "Someone without an account. You enter their buy-ins and cash-out.", options, cancelButtonIndex: guests.length + 1 },
      (i) => {
        if (i < guests.length) void seat(guests[i].id);
        else if (i === guests.length) newGuest();
      },
    );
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
      `Delete this ${thing}?`,
      logged
        ? "Everyone's results, notes and photos for it are removed, and it comes off the stats and the feed. This can't be undone."
        : "Everyone's buy-ins, cash-outs, logs and photos for it are removed, and it comes off the stats and the feed. This can't be undone.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: `Delete ${thing}`,
          style: 'destructive',
          onPress: async () => {
            try {
              await removePhotoFiles(await deleteSession(session.id));
              router.back();
            } catch {
              Alert.alert(
                `Couldn't delete the ${thing}`,
                logged
                  ? 'Only whoever logged it, or the group owner or admins, can delete it.'
                  : 'Only the person who made it, or the group owner, can delete it, once it has ended.',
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
      <Stack.Screen
        options={{
          title,
          headerShown: true,
          headerRight: recap ? () => <IconButton symbol="square.and.arrow.up" fallback="⇪" label="Share recap" onPress={recapShare.open} size={20} /> : undefined,
        }}
      />
      {logged ? (
        <Text style={styles.ownerLine}>{formatSessionTimes(session.started_at, session.ended_at)}</Text>
      ) : (
        <View style={styles.timerBox} accessibilityLabel={`Session time ${live.elapsed}`}>
          <Text style={styles.timer}>{live.elapsed}</Text>
          <Text style={styles.timerLabel}>{isLive ? 'playing' : 'ended'}</Text>
          <Text style={styles.timerLabel}>{formatSessionTimes(session.started_at, session.ended_at)}</Text>
        </View>
      )}
      {isLive && ownerName ? <Text style={styles.ownerLine}>{`Run by ${isOwner ? 'you' : ownerName}`}</Text> : null}
      {isLive && isOwner && me && !me.is_live ? (
        <Text style={styles.hint}>{"You've cashed out. Hand the session to someone still playing so they can end it."}</Text>
      ) : null}
      {settle && isLive ? (
        <Text style={styles.ownerLine}>{'No bank tonight. Who pays who shows here when the session ends.'}</Text>
      ) : null}
      {isLive && !me ? <Button title="Join this session" onPress={join} busy={joining} /> : null}
      {gamesForSession(session).map((game) =>
        game.Panel ? <game.Panel key={game.key} {...view} /> : null,
      )}
      {isLive && isOwner && !logged ? <Button title="Add a guest" variant="secondary" onPress={() => void addGuest()} /> : null}
      {settle && !isLive ? <SettleUpCard title={title} players={players} results={results} currency={currency} /> : null}
      {isOwner && !logged ? <Button title="Rename session" variant="secondary" onPress={rename} /> : null}
      {canPost && me ? (
        <>
          <LogEditor
            key={`title:${session.id}`}
            label="Post title"
            placeholder={`e.g. "Rivered twice and still up"`}
            initial={me.post_title}
            onSave={(t) => setMyPostTitle(session.id, t)}
            maxLength={80}
            multiline={false}
          />
          <LogEditor
            key={`me:${session.id}`}
            label="Caption"
            placeholder="Your notes from the night. They go on the feed with your result."
            initial={me.log}
            onSave={(t) => setMyLog(session.id, t)}
          />
        </>
      ) : null}
      <SessionPhotos
        sessionId={session.id}
        players={players}
        myUserId={profile?.id ?? null}
        isHost={isOwner}
        canAdd={canPost}
      />
      {recapShare.offscreen}
      {canHandOver ? <Button title="Hand over session" variant="secondary" onPress={handOver} /> : null}
      {isLive && isOwner ? <Button title="End session" variant="danger" onPress={() => confirmEnd()} busy={ending} /> : null}
      {canDelete ? <Button title={`Delete ${thing}`} variant="danger" onPress={confirmDelete} /> : null}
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
