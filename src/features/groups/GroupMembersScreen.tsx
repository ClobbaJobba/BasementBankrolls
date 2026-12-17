import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { listBlockedIds } from '../../api/account';
import { listGroupMembers } from '../../api/groups';
import { useAuth } from '../../lib/auth';
import { useAsync } from '../../lib/useAsync';
import { PersonRow } from '../../ui/PersonRow';
import { openProfile } from '../../ui/ProfileLink';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { memberActions } from './memberActions';

const roleLabel = { owner: 'Owner', admin: 'Admin', member: '' } as const;

/** View members (route /group/<id>/members): everyone in the group; tap someone for their profile, block or report. */
export function GroupMembersScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const state = useAsync(async () => {
    const [members, blocked] = await Promise.all([listGroupMembers(id), listBlockedIds()]);
    return { members, blocked };
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void state.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) return <ErrorView onRetry={state.reload} />;
  const { members, blocked } = state.data;

  return (
    <Screen scroll>
      <Stack.Screen options={{ title: `Members (${members.length})` }} />
      {members.map((m) =>
        m.userId === profile?.id ? (
          <PersonRow
            key={m.userId}
            name={`${m.displayName} (you)`}
            username={m.username}
            avatarPath={m.avatarUrl}
            right={roleLabel[m.role]}
            label="Your profile"
            onPress={() => openProfile(m.userId)}
          />
        ) : (
          <PersonRow
            key={m.userId}
            name={m.displayName}
            username={m.username}
            avatarPath={m.avatarUrl}
            right={blocked.includes(m.userId) ? 'Blocked' : roleLabel[m.role]}
            label={`Options for ${m.displayName}`}
            onPress={() => memberActions(m, blocked.includes(m.userId), state.reload)}
          />
        ),
      )}
    </Screen>
  );
}
