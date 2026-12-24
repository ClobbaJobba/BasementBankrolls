import { router, useLocalSearchParams } from 'expo-router';

import { getGameNight, updateGameNight } from '../../api/nights';
import { useAsync } from '../../lib/useAsync';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { Body } from '../../ui/Title';
import { NightForm } from './NightForm';

/** Changing a night you host (route /night/<id>/edit). Everyone keeps their answer. */
export function EditNightScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useAsync(async () => ({ night: await getGameNight(id) }), [id]);
  if (!state.data) return state.error ? <ErrorView onRetry={state.reload} /> : <Loading />;
  const { night } = state.data;
  if (night?.status !== 'scheduled') {
    return (
      <Screen>
        <Body muted>This game has already started or been called off.</Body>
      </Screen>
    );
  }
  return (
    <NightForm
      groupId={night.groupId}
      night={night}
      submitTitle="Save changes"
      onSave={async (input) => {
        await updateGameNight(id, input);
        router.back();
      }}
    />
  );
}
