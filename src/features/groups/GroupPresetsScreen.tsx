import { useLocalSearchParams } from 'expo-router';

import { getGroup, getMyGroupRole } from '../../api/groups';
import { useAuth } from '../../lib/auth';
import { useAsync } from '../../lib/useAsync';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { GroupPresetsTab } from './GroupPresetsTab';

/** A group's presets and chip stacks (route /group/<id>/presets), from Manage, or a member's ••• menu. */
export function GroupPresetsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const state = useAsync(async () => {
    const [group, role] = await Promise.all([getGroup(id), getMyGroupRole(id)]);
    return { group, role };
  }, [id]);

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) return <ErrorView onRetry={state.reload} />;
  return (
    <Screen scroll>
      <GroupPresetsTab group={state.data.group} myId={profile?.id} role={state.data.role ?? undefined} />
    </Screen>
  );
}
