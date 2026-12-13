import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { ActionSheetIOS, Alert, Share, StyleSheet, View } from 'react-native';

import { blockUser, listBlockedIds, reportUser, unblockUser } from '../../api/account';
import {
  addGroupMember,
  approveJoinRequest,
  declineJoinRequest,
  getGroup,
  inviteLink,
  listGroupMembers,
  listJoinRequests,
} from '../../api/groups';
import { listFriends } from '../../api/people';
import { listPresets } from '../../api/presets';
import { toApiError } from '../../api/rpc';
import { listGroupSessions, startSession } from '../../api/sessions';
import type { GroupMember } from '../../api/types';
import { useAuth } from '../../lib/auth';
import { sessionTitle } from '../../lib/sessionTitle';
import { formatElapsed } from '../../lib/time';
import { LeaderboardSection } from '../stats/LeaderboardSection';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Card, Row, SectionTitle } from '../../ui/Card';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { space } from '../../ui/theme';
import { groupErrorText } from './messages';

const roleLabel = { owner: 'Owner', admin: 'Admin', member: '' } as const;

export function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const state = useAsync(async () => {
    const [group, members, sessions, presets, blocked, requests] = await Promise.all([
      getGroup(id),
      listGroupMembers(id),
      listGroupSessions(id),
      listPresets(id),
      listBlockedIds(),
      listJoinRequests(id),
    ]);
    return { group, members, sessions, presets, blocked, requests };
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void state.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) return <ErrorView onRetry={state.reload} />;

  const { group, members, sessions, presets, blocked, requests } = state.data;
  const myRole = members.find((m) => m.userId === profile?.id)?.role;
  const canManage = myRole === 'owner' || myRole === 'admin';
  const liveSessions = sessions.filter((s) => s.status === 'live');
  const pastSessions = sessions.filter((s) => s.status === 'ended');

  /** With presets saved, asks which one to play (or a custom game); otherwise starts straight away. */
  function chooseAndStart() {
    if (presets.length === 0) return void start();
    const options = [...presets.map((p) => p.name), 'Custom game', 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'What are you playing?', options, cancelButtonIndex: options.length - 1 },
      (index) => {
        if (index < presets.length) void start(presets[index].id);
        else if (index === presets.length) void start();
      },
    );
  }

  async function start(presetId?: string) {
    try {
      const session = await startSession(group.id, { presetId });
      router.push(`/session/${session.id}`);
    } catch (e) {
      const code = toApiError(e).code;
      Alert.alert(
        "Couldn't start a session",
        code === 'already_in_live_session'
          ? "You're already playing in a session. Submit your chip stack there first."
          : code === 'not_allowed'
            ? 'In this group, only the owner and admins can start sessions.'
            : 'Check your connection and try again.',
      );
    }
  }

  /** Block, unblock or report another member (App Store rules require both). */
  function memberActions(m: GroupMember) {
    const isBlocked = blocked.includes(m.userId);
    const options = ['View profile', isBlocked ? 'Unblock' : 'Block', 'Report', 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: m.displayName, options, cancelButtonIndex: 3, destructiveButtonIndex: isBlocked ? undefined : 1 },
      (index) => {
        if (index === 0) {
          router.push(`/user/${m.userId}`);
        } else if (index === 1) {
          void (isBlocked ? unblockUser(m.userId) : blockUser(m.userId)).then(state.reload, () =>
            Alert.alert('Something went wrong', 'Check your connection and try again.'),
          );
        } else if (index === 2) {
          Alert.prompt(`Report ${m.displayName}`, "What happened? We'll review it.", [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Send report',
              onPress: (reason?: string) => {
                if (!reason?.trim()) return;
                reportUser(m.userId, reason).then(
                  () => Alert.alert('Thanks', 'Your report was sent.'),
                  () => Alert.alert("Couldn't send the report", 'Check your connection and try again.'),
                );
              },
            },
          ]);
        }
      },
    );
  }

  function answerRequest(userId: string, approve: boolean) {
    (approve ? approveJoinRequest(group.id, userId) : declineJoinRequest(group.id, userId)).then(state.reload, (e: unknown) =>
      Alert.alert('Something went wrong', groupErrorText(toApiError(e).code)),
    );
  }

  /** Pick a friend who isn't in the group yet, or type any username. */
  async function addPeople() {
    let friends: { username: string; displayName: string; id: string }[] = [];
    try {
      friends = (await listFriends()).filter((f) => !members.some((m) => m.userId === f.id));
    } catch {
      // No friends list (e.g. offline): fall back to typing a username.
    }
    if (friends.length === 0) return addByUsername();
    const options = [...friends.map((f) => f.displayName), 'Enter a username', 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Add to the group', message: "They'll be in straight away.", options, cancelButtonIndex: options.length - 1 },
      (index) => {
        if (index < friends.length) {
          addGroupMember(group.id, friends[index].username).then(state.reload, (e: unknown) =>
            Alert.alert("Couldn't add them", groupErrorText(toApiError(e).code)),
          );
        } else if (index === friends.length) addByUsername();
      },
    );
  }

  function addByUsername() {
    Alert.prompt('Add someone', "Enter their username. They'll be in the group straight away.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Add',
        onPress: (username?: string) => {
          const name = username?.trim().replace(/^@/, '');
          if (!name) return;
          addGroupMember(group.id, name).then(state.reload, (e: unknown) =>
            Alert.alert("Couldn't add them", groupErrorText(toApiError(e).code)),
          );
        },
      },
    ]);
  }

  async function invite() {
    await Share.share({ message: `Join ${group.name} on Basement Bankrolls: ${inviteLink(group.invite_token)}` });
  }

  return (
    <Screen scroll>
      <Stack.Screen options={{ title: group.name, headerShown: true }} />
      {liveSessions.map((s) => (
        <Card key={s.id} onPress={() => router.push(`/session/${s.id}`)} label="Open live session">
          <Row left="Live session" sub="Tap to open or join" right={formatElapsed(new Date(s.started_at), new Date())} />
        </Card>
      ))}
      <Button title="Start a session" onPress={chooseAndStart} />
      {canManage ? <Button title="Add people" variant="secondary" onPress={() => void addPeople()} /> : null}
      {canManage ? <Button title="Share invite link" variant="secondary" onPress={invite} /> : null}
      {canManage && requests.length > 0 ? <SectionTitle>{`Join requests (${requests.length})`}</SectionTitle> : null}
      {canManage
        ? requests.map((r) => (
            <Card key={r.userId}>
              <Row left={r.displayName} sub={`@${r.username} wants to join`} />
              <View style={styles.requestActions}>
                <View style={styles.requestAction}>
                  <Button title="Approve" onPress={() => answerRequest(r.userId, true)} />
                </View>
                <View style={styles.requestAction}>
                  <Button title="Decline" variant="secondary" onPress={() => answerRequest(r.userId, false)} />
                </View>
              </View>
            </Card>
          ))
        : null}
      <LeaderboardSection groupId={group.id} currency={group.currency} version={pastSessions.length} />
      <SectionTitle>{`Members (${members.length})`}</SectionTitle>
      {members.map((m) =>
        m.userId === profile?.id ? (
          <Card key={m.userId}>
            <Row left={`${m.displayName} (you)`} sub={`@${m.username}`} right={roleLabel[m.role]} />
          </Card>
        ) : (
          <Card key={m.userId} onPress={() => memberActions(m)} label={`Options for ${m.displayName}`}>
            <Row
              left={m.displayName}
              sub={`@${m.username}`}
              right={blocked.includes(m.userId) ? 'Blocked' : roleLabel[m.role]}
            />
          </Card>
        ),
      )}
      {pastSessions.length > 0 ? <SectionTitle>Past sessions</SectionTitle> : null}
      {pastSessions.map((s) => (
        <Card key={s.id} onPress={() => router.push(`/session/${s.id}`)} label="Open session">
          <Row left={sessionTitle(s, presets.find((p) => p.id === s.preset_id)?.name ?? group.name)} sub={s.ended_at ? `Played ${formatElapsed(new Date(s.started_at), new Date(s.ended_at))}` : undefined} />
        </Card>
      ))}
      <Button title="Game presets" variant="secondary" onPress={() => router.push(`/group/${group.id}/presets`)} />
      <Button title="Group settings" variant="secondary" onPress={() => router.push(`/group/${group.id}/settings`)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  requestActions: { flexDirection: 'row', gap: space.sm },
  requestAction: { flex: 1 },
});
