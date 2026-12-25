import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { getGameNight, type GameNight } from '../../api/nights';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { HeaderTextButton } from '../../ui/HeaderTextButton';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { Body } from '../../ui/Title';
import { GameChoices, ReadyCard } from '../groups/GameChoices';
import { lastSetupLines, laterChoices } from '../groups/StartGameScreen';
import { planOf, planParam } from './plan';
import { PlanFields } from './PlanFields';
import { planIsAhead, saveNight } from './scheduleActions';

/** Changing a night you host (route /night/<id>/edit), laid out like New game's Later. Everyone keeps their answer. */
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
  return <EditNight night={night} />;
}

function EditNight({ night }: { night: GameNight }) {
  const [plan, setPlan] = useState(() => planOf(night));
  const [busy, setBusy] = useState(false);
  const setup = lastSetupLines(night, night.currency);

  async function save() {
    setBusy(true);
    await saveNight(night.id, plan, night);
    setBusy(false);
  }

  return (
    <Screen scroll>
      <Stack.Screen options={{ headerLeft: () => <HeaderTextButton title="Cancel" onPress={() => router.back()} /> }} />
      <PlanFields plan={plan} onChange={(change) => setPlan((p) => ({ ...p, ...change }))} />
      <ReadyCard label="Keep this setup" title={setup.title} detail={setup.detail}>
        <Button title="Save changes" onPress={() => void save()} busy={busy} />
      </ReadyCard>
      <GameChoices
        heading="Or set up a new one"
        choices={laterChoices((game) => planIsAhead(plan) && router.push(`/group/${night.groupId}/new-session?game=${game}&plan=${planParam(plan, night.id)}`))}
      />
    </Screen>
  );
}
