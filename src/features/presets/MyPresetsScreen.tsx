import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

import { listMyGroups } from '../../api/groups';
import { listPresets } from '../../api/presets';
import { useAsync } from '../../lib/useAsync';
import { Card, Row } from '../../ui/Card';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { Body } from '../../ui/Title';

/** "10/20 NLH, Friday deep stack" or "No presets yet". */
export function presetNames(names: string[]): string {
  return names.length === 0 ? 'No presets yet' : names.join(', ');
}

/**
 * Presets (route /presets, from the side menu): each of your groups with its saved game setups.
 * Tap a group to add or edit its presets.
 */
export function MyPresetsScreen() {
  const state = useAsync(async () => {
    const groups = await listMyGroups();
    const presets = await Promise.all(groups.map((g) => listPresets(g.id)));
    return groups.map((g, i) => ({ group: g, names: presets[i].map((p) => p.name) }));
  }, []);

  useFocusEffect(
    useCallback(() => {
      void state.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) return <ErrorView onRetry={state.reload} />;

  return (
    <Screen scroll>
      <Body muted>{"Presets save a group's usual stakes so starting a session is one tap. Pick a group to add or edit its presets."}</Body>
      {state.data.length === 0 ? <Body muted>Join or start a group to save presets.</Body> : null}
      {state.data.map(({ group, names }) => (
        <Card key={group.id} onPress={() => router.push(`/group/${group.id}/presets`)} label={`${group.name} presets`}>
          <Row left={group.name} sub={presetNames(names)} right="›" />
        </Card>
      ))}
    </Screen>
  );
}
