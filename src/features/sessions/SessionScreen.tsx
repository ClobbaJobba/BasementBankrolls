import { Redirect, router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { ActionSheetIOS, Alert, StyleSheet, Text, View } from 'react-native';

import { getMyGroupRole } from '../../api/groups';
import { addGuestToSession } from '../../api/guests';
import { removePhotoFiles } from '../../api/photos';
import {
  deleteSession,
  endSession,
  gamesForSession,
  joinSession,
  removeSeat,
  renameSession,
  setCohost,
  setMyLog,
  setMyPostTitle,
  transferSessionOwner,
} from '../../api/sessions';
import { toApiError } from '../../api/rpc';
import type { SessionPlayer } from '../../api/types';
import type { SessionView } from '../../games/types';
import { useAuth } from '../../lib/auth';
import { sessionTitle } from '../../lib/sessionTitle';
import { formatSessionTimes } from '../../lib/time';
import { useAsync } from '../../lib/useAsync';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { SectionTitle } from '../../ui/Card';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { colors, radius, space } from '../../ui/theme';
import { recapFromSession, recapSubtitle } from '../recap/recap';
import { useRecapShare } from '../recap/RecapCard';
import { IconButton } from '../../ui/IconButton';
import { AddGuestSheet } from './AddGuestSheet';
import { CohostSheet } from './CohostSheet';
import { LogEditor } from './LogEditor';
import { SessionPhotos } from './SessionPhotos';
import { SettleUpCard } from './SettleUpCard';
import { differenceMessage, endErrorMessage } from './messages';
import { useLiveSession } from './useLiveSession';

/** A live (or ended) session: the timer, then the panel for the session's game. Logged games (flips) show no timer. */
export function SessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const live = useLiveSession(id);
  const [joining, setJoining] = useState(false);
  const [ending, setEnding] = useState(false);
  const [guestSheet, setGuestSheet] = useState(false);
  const [cohostSheet, setCohostSheet] = useState(false);
  const groupId = live.data?.session.group_id;
  const myRole = useAsync(async () => (groupId ? getMyGroupRole(groupId) : null), [groupId]);
  // The recap card, once the session has ended: sent from the share icon in the top right.
  const recap =
    live.data && !live.data.isPersonal && live.data.numbers === 'full'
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
  const cohosts = live.data.cohosts;
  // A co-host helps run a live session: the same tools, minus their own approvals and ending it.
  const isCohost = isLive && !isOwner && cohosts.some((c) => c.userId === profile?.id);
  const runsIt = isOwner || isCohost;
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
  // Who could take over: co-hosts first (seated or not), then anyone still playing.
  const candidates = [
    ...cohosts,
    ...players.flatMap((p) => (p.is_live && p.user_id && !cohosts.some((c) => c.userId === p.user_id) ? [{ userId: p.user_id, name: p.display_name }] : [])),
  ].filter((c) => c.userId !== session.owner_id);
  const ownerName = live.data.hostName;
  const view: SessionView = {
    session,
    players,
    gameData,
    currency,
    me,
    isOwner,
    isCohost,
    myUserId: profile?.id ?? null,
    groupRole: myRole.data ?? null,
    numbers: live.data.numbers,
    places: live.data.places,
    myResultCents: me && results.some((r) => r.player_id === me.id) ? results.reduce((sum, r) => sum + (r.player_id === me.id ? r.result_cents : 0), 0) : null,
    refresh: live.refresh,
  };
  // A game that's only logged after the fact (flips) has no timer, just its date.
  const logged = !!loggedGame;
  // The top of the hero card: live or ended, who runs it, and the clock. The game's panel
  // puts it at the top of its own hero card, under which go the pot and your numbers.
  const helpers = cohosts.map((c) => (c.userId === profile?.id ? 'you' : c.name));
  const runBy =
    isLive && ownerName ? ` · hosted by ${isOwner ? 'you' : ownerName}${helpers.length > 0 ? `, co-hosted by ${helpers.join(' and ')}` : ''}` : '';
  const heroTop = (
    <View style={styles.heroTop}>
      <View style={styles.badgeLine}>
        <Badge title={isLive ? '● Live' : 'Ended'} tone={isLive ? 'live' : 'muted'} />
        <Text style={styles.heroLine}>{`${formatSessionTimes(session.started_at, session.ended_at)}${runBy}`}</Text>
      </View>
      <Text style={styles.timer} accessibilityLabel={`Session time ${live.elapsed}`}>
        {live.elapsed}
      </Text>
    </View>
  );
  if (!logged) {
    view.hero = heroTop;
    if (isLive && runsIt) view.onAddGuest = () => setGuestSheet(true);
    if (isLive) view.onRemoveSeat = confirmRemoveSeat;
  }
  const canEnd = isLive && isOwner;
  // Started without a seat and nobody joined: there's nothing to end, so it's cancelled instead.
  const empty = players.length === 0;
  const hasPanel = gamesForSession(session).some((g) => !!g.Panel);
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

  /** The host seats a guest (someone without an account) from the Add a guest sheet. */
  async function seatGuest(guestId: string) {
    await addGuestToSession(session.id, guestId);
    await live.refresh();
  }

  /** Takes a seat with nothing on it away: yours (joined by mistake), or anyone's if you run the session. */
  function confirmRemoveSeat(player: SessionPlayer) {
    const mine = player.user_id !== null && player.user_id === profile?.id;
    Alert.alert(
      mine ? (isOwner ? 'Give up your seat?' : 'Leave this session?') : `Take ${player.display_name} off the table?`,
      mine
        ? isOwner
          ? "You haven't bought in. You keep hosting, and can take a seat again while it's live."
          : "You haven't bought in, so nothing is saved for you. You can join again while it's live."
        : "They haven't bought in, so nothing is lost. They can be added again.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: mine ? (isOwner ? 'Give up seat' : 'Leave') : 'Take off',
          style: 'destructive',
          onPress: () =>
            void removeSeat(player.id).then(live.refresh, async (e: unknown) => {
              await live.refresh();
              Alert.alert(
                mine ? "Couldn't leave" : "Couldn't take them off",
                toApiError(e).code === 'seat_in_use'
                  ? 'There are buy-ins or a cash-out on this seat now, so it has to stay.'
                  : 'Check your connection and try again.',
              );
            }),
        },
      ],
    );
  }

  async function end(name: string, withDifference = false) {
    setEnding(true);
    try {
      if (name !== (session.name ?? '')) await renameSession(session.id, name);
      await endSession(session.id, withDifference);
      await live.refresh();
    } catch (e) {
      const err = toApiError(e);
      if (err.code === 'ledger_mismatch') {
        Alert.alert("The bank doesn't add up", differenceMessage(Number(err.detail ?? 0), currency, live.data?.bankDifferenceNote), [
          { text: 'Fix the numbers', style: 'cancel' },
          { text: 'End anyway', style: 'destructive', onPress: () => void end(name, true) },
        ]);
        return;
      }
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

  /** The host cancels a session nobody ever sat down at. */
  function confirmCancel() {
    Alert.alert('Cancel this session?', "Nobody is at the table, so there's nothing to save.", [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Cancel session',
        style: 'destructive',
        onPress: () =>
          void deleteSession(session.id).then(
            () => router.back(),
            async () => {
              await live.refresh();
              Alert.alert("Couldn't cancel the session", 'Someone may have just joined. Otherwise, check your connection and try again.');
            },
          ),
      },
    ]);
  }

  /** Lets the owner (or a group owner/admin) give the session to a co-host or someone still playing. */
  function handOver() {
    if (candidates.length === 0) {
      Alert.alert('Nobody to hand over to', 'Only co-hosts, and players who are still playing (not cashed out), can take over the session.');
      return;
    }
    const options = [...candidates.map((c) => c.name), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Who runs the session now?', message: 'They can edit anyone\'s numbers and end the session.', options, cancelButtonIndex: candidates.length },
      (index) => {
        const next = candidates[index];
        if (!next) return;
        transferSessionOwner(session.id, next.userId).then(live.refresh, (e: unknown) =>
          Alert.alert(
            "Couldn't hand over the session",
            toApiError(e).code === 'invalid_new_owner'
              ? `${next.name} has cashed out or left the group. Pick someone still playing, or a co-host.`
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

  // The session's less common actions live in a "..." menu in the header.
  const menu: { label: string; run(): void; destructive?: boolean }[] = [];
  if (isOwner && !logged) menu.push({ label: 'Rename session', run: rename });
  if (canHandOver) menu.push({ label: 'Hand over session', run: handOver });
  if (canDelete) menu.push({ label: `Delete ${thing}`, run: confirmDelete, destructive: true });
  function showMenu() {
    const destructive = menu.findIndex((m) => m.destructive);
    ActionSheetIOS.showActionSheetWithOptions(
      {
        options: [...menu.map((m) => m.label), 'Cancel'],
        cancelButtonIndex: menu.length,
        destructiveButtonIndex: destructive >= 0 ? destructive : undefined,
      },
      (index) => menu[index]?.run(),
    );
  }
  const headerRight =
    recap || menu.length > 0
      ? () => (
          <View style={styles.headerButtons}>
            {recap ? <IconButton symbol="square.and.arrow.up" fallback="⇪" label="Share recap" onPress={recapShare.open} size={20} /> : null}
            {menu.length > 0 ? <IconButton symbol="ellipsis" fallback="•••" label="Session options" onPress={showMenu} size={20} /> : null}
          </View>
        )
      : undefined;
  // Ending and handing over sit on the panel's Host tab, away from everyone's own buttons.
  const hostTools = canEnd ? (
    <>
      <SectionTitle>The session</SectionTitle>
      <Button title={cohosts.length > 0 ? `Co-hosts · ${cohosts.length}` : 'Add a co-host'} variant="secondary" onPress={() => setCohostSheet(true)} />
      <Button title="Hand over session" variant="secondary" onPress={handOver} />
      {empty ? (
        <Button title="Cancel session" variant="danger" onPress={confirmCancel} />
      ) : (
        <Button title="End session" variant="danger" onPress={() => confirmEnd()} busy={ending} />
      )}
    </>
  ) : undefined;
  if (hasPanel) view.hostTools = hostTools;

  return (
    <Screen scroll>
      <Stack.Screen options={{ title, headerShown: true, headerRight }} />
      {logged ? (
        <Text style={styles.ownerLine}>{formatSessionTimes(session.started_at, session.ended_at)}</Text>
      ) : hasPanel ? null : (
        <View style={styles.hero}>{heroTop}</View>
      )}
      {isLive && isOwner && me && !me.is_live ? (
        <Text style={styles.hint}>{"You've cashed out and you're still hosting. If you're leaving, hand the session over or add a co-host."}</Text>
      ) : null}
      {isLive && !me ? <Button title={runsIt ? 'Take a seat' : 'Join this session'} variant={runsIt ? 'secondary' : 'primary'} onPress={join} busy={joining} /> : null}
      {gamesForSession(session).map((game) =>
        game.Panel ? <game.Panel key={game.key} {...view} /> : null,
      )}
      {hasPanel ? null : hostTools}
      {cohostSheet && canEnd ? (
        <CohostSheet
          groupId={session.group_id}
          hostId={session.owner_id}
          cohostIds={cohosts.map((c) => c.userId)}
          onSet={async (userId, on) => {
            await setCohost(session.id, userId, on);
            await live.refresh();
          }}
          onClose={() => setCohostSheet(false)}
        />
      ) : null}
      {guestSheet && isLive && runsIt && !logged ? (
        <AddGuestSheet
          groupId={session.group_id}
          groupName={live.data.groupName ?? 'this group'}
          seatedGuestIds={players.flatMap((p) => (p.guest_id ? [p.guest_id] : []))}
          onSeat={seatGuest}
          onClose={() => setGuestSheet(false)}
        />
      ) : null}
      {settle && !isLive && live.data.numbers !== 'full' ? (
        // Who pays who would give everyone's results away. What you owe or are owed is on Debts.
        session.tracks_debts ? (
          <Button title="What you owe and are owed" variant="secondary" onPress={() => router.push(`/group/${session.group_id}/debts` as Href)} />
        ) : null
      ) : settle && !isLive ? <SettleUpCard title={title} players={players} results={results} currency={currency} onOpenDebts={session.tracks_debts ? () => router.push(`/group/${session.group_id}/debts` as Href) : undefined} /> : null}
      {canPost && me ? (
        <>
          <LogEditor
            key={`title:${session.id}`}
            label="Your headline"
            placeholder={`e.g. "Rivered twice and still up"`}
            initial={me.post_title}
            onSave={(t) => setMyPostTitle(session.id, t)}
            maxLength={80}
            multiline={false}
          />
          <LogEditor
            key={`me:${session.id}`}
            label="Caption"
            placeholder="Your notes from the night. They go on the session's post next to your result."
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  heroTop: { gap: space.xs },
  badgeLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  heroLine: { color: colors.muted, fontSize: 14, flexShrink: 1 },
  timer: { color: colors.text, fontSize: 44, fontWeight: '800', fontVariant: ['tabular-nums'] },
  ownerLine: { color: colors.muted, textAlign: 'center' },
  hint: { color: colors.accent, textAlign: 'center' },
  headerButtons: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
