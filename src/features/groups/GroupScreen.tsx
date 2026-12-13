import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { ActionSheetIOS, Alert, Share } from 'react-native';

import { blockUser, listBlockedIds, reportUser, unblockUser } from '../../api/account';
import { getGroup, inviteLink, listGroupMembers } from '../../api/groups';
import { listPresets } from '../../api/presets';
import { toApiError } from '../../api/rpc';
import { listGroupSessions, startSession } from '../../api/sessions';
import type { GroupMember } from '../../api/types';
import { useAuth } from '../../lib/auth';
import { formatElapsed } from '../../lib/time';
import { LeaderboardSection } from '../stats/LeaderboardSection';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Card, Row, SectionTitle } from '../../ui/Card';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';

const roleLabel = { owner: 'Owner', admin: 'Admin', member: '' } as const;

export function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const state = useAsync(async () => {
    const [group, members, sessions, presets, blocked] = await Promise.all([
      getGroup(id),
      listGroupMembers(id),
      listGroupSessions(id),
      listPresets(id),
      listBlockedIds(),
    ]);
    return { group, members, sessions, presets, blocked };
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void state.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) return <ErrorView onRetry={state.reload} />;

  const { group, members, sessions, presets, blocked } = state.data;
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
    const options = [isBlocked ? 'Unblock' : 'Block', 'Report', 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: m.displayName, options, cancelButtonIndex: 2, destructiveButtonIndex: isBlocked ? undefined : 0 },
      (index) => {
        if (index === 0) {
          void (isBlocked ? unblockUser(m.userId) : blockUser(m.userId)).then(state.reload, () =>
            Alert.alert('Something went wrong', 'Check your connection and try again.'),
          );
        } else if (index === 1) {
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
      <Button title="Invite friends" variant="secondary" onPress={invite} />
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
          <Row left={new Date(s.started_at).toLocaleDateString()} sub={s.ended_at ? `Played ${formatElapsed(new Date(s.started_at), new Date(s.ended_at))}` : undefined} />
        </Card>
      ))}
      <Button title="Game presets" variant="secondary" onPress={() => router.push(`/group/${group.id}/presets`)} />
      <Button title="Group settings" variant="secondary" onPress={() => router.push(`/group/${group.id}/settings`)} />
    </Screen>
  );
}
