import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { listGameNights } from '../../api/nights';
import { useAuth } from '../../lib/auth';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { NightCard } from './NightCard';

/** Every game a group has coming up (route /group/<id>/nights), from Manage. */
export function GroupNightsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const state = useAsync(() => listGameNights(id), [id]);
  useFocusEffect(
    useCallback(() => {
      void state.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );
  if (!state.data) return state.error ? <ErrorView onRetry={state.reload} /> : <Loading />;
  const schedule = () => router.push(`/group/${id}/start?when=later`);
  if (state.data.length === 0) {
    return (
      <Screen scroll>
        <EmptyState emoji="📅" title="Nothing scheduled" text="Pick a date and everyone in the group can say if they're in." action={{ title: 'Schedule a game', onPress: schedule }} />
      </Screen>
    );
  }
  return (
    <Screen scroll footer={<Button title="Schedule a game" onPress={schedule} />}>
      {state.data.map((n) => (
        <NightCard key={n.id} night={n} myId={profile?.id} showGroup={false} />
      ))}
    </Screen>
  );
}
