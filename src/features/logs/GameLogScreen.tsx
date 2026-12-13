import { Stack, useLocalSearchParams } from 'expo-router';

import { getGame } from '../../games/registry';
import { ErrorView } from '../../ui/StateViews';

/**
 * Logging a game after the fact from a group page (route /group/<id>/log/<game>, with
 * ?session=<id> when editing). The form itself comes from the game's plug-in.
 */
export function GameLogScreen() {
  const { id, kind, session } = useLocalSearchParams<{ id: string; kind: string; session?: string }>();
  let entry;
  try {
    entry = getGame(kind).logEntry;
  } catch {
    entry = undefined;
  }
  if (!entry) return <ErrorView message="This game can't be logged." />;
  const { Form, screenTitle } = entry;
  return (
    <>
      <Stack.Screen options={{ title: session ? `Edit ${screenTitle.toLowerCase()}` : `Log a ${screenTitle.toLowerCase()}` }} />
      <Form groupId={id} sessionId={session ?? null} />
    </>
  );
}
