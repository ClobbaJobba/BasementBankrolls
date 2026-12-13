import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { Share } from 'react-native';

import { getGroup, inviteLink, listGroupMembers } from '../../api/groups';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Card, Row, SectionTitle } from '../../ui/Card';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';

const roleLabel = { owner: 'Owner', admin: 'Admin', member: '' } as const;

export function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useAsync(async () => {
    const [group, members] = await Promise.all([getGroup(id), listGroupMembers(id)]);
    return { group, members };
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void state.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) return <ErrorView onRetry={state.reload} />;

  const { group, members } = state.data;

  async function invite() {
    await Share.share({ message: `Join ${group.name} on Basement Bankrolls: ${inviteLink(group.invite_token)}` });
  }

  return (
    <Screen scroll>
      <Stack.Screen options={{ title: group.name, headerShown: true }} />
      <Button title="Invite friends" onPress={invite} />
      <SectionTitle>{`Members (${members.length})`}</SectionTitle>
      <Card>
        {members.map((m) => (
          <Row key={m.userId} left={m.displayName} sub={`@${m.username}`} right={roleLabel[m.role]} />
        ))}
      </Card>
      <Button title="Group settings" variant="secondary" onPress={() => router.push(`/group/${group.id}/settings`)} />
    </Screen>
  );
}
