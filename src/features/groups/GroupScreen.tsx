import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { Alert, Share } from 'react-native';

import { getGroup, inviteLink, listGroupMembers } from '../../api/groups';
import { toApiError } from '../../api/rpc';
import { listGroupSessions, startSession } from '../../api/sessions';
import { formatElapsed } from '../../lib/time';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Card, Row, SectionTitle } from '../../ui/Card';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';

const roleLabel = { owner: 'Owner', admin: 'Admin', member: '' } as const;

export function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useAsync(async () => {
    const [group, members, sessions] = await Promise.all([getGroup(id), listGroupMembers(id), listGroupSessions(id)]);
    return { group, members, sessions };
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void state.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) return <ErrorView onRetry={state.reload} />;

  const { group, members, sessions } = state.data;
  const liveSessions = sessions.filter((s) => s.status === 'live');
  const pastSessions = sessions.filter((s) => s.status === 'ended');

  async function start() {
    try {
      const session = await startSession(group.id);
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
      <Button title="Start a session" onPress={start} />
      <Button title="Invite friends" variant="secondary" onPress={invite} />
      <SectionTitle>{`Members (${members.length})`}</SectionTitle>
      <Card>
        {members.map((m) => (
          <Row key={m.userId} left={m.displayName} sub={`@${m.username}`} right={roleLabel[m.role]} />
        ))}
      </Card>
      {pastSessions.length > 0 ? <SectionTitle>Past sessions</SectionTitle> : null}
      {pastSessions.map((s) => (
        <Card key={s.id} onPress={() => router.push(`/session/${s.id}`)} label="Open session">
          <Row left={new Date(s.started_at).toLocaleDateString()} sub={s.ended_at ? `Played ${formatElapsed(new Date(s.started_at), new Date(s.ended_at))}` : undefined} />
        </Card>
      ))}
      <Button title="Group settings" variant="secondary" onPress={() => router.push(`/group/${group.id}/settings`)} />
    </Screen>
  );
}
