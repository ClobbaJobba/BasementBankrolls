import { router, useLocalSearchParams } from 'expo-router';

import { listGroupChipStacks } from '../../api/chipStacks';
import { getGroup } from '../../api/groups';
import { listGroupPresets } from '../../api/presets';
import { useAsync } from '../../lib/useAsync';
import { ErrorView, Loading } from '../../ui/StateViews';
import { ChipStackForm } from '../chips/ChipToolScreen';
import { PresetForm } from '../presets/PresetsScreen';

const close = async () => {
  if (router.canGoBack()) router.back();
};

/**
 * New or edit a group's preset (route /group/[id]/preset, with ?preset=<id> to edit), from
 * the group's Presets tab or Start a session. The same form as your own presets.
 */
export function GroupPresetEditScreen() {
  const { id, preset: presetId } = useLocalSearchParams<{ id: string; preset?: string }>();
  const state = useAsync(async () => {
    const [group, presets] = await Promise.all([getGroup(id), presetId ? listGroupPresets(id) : Promise.resolve([])]);
    return { group, preset: presets.find((p) => p.id === presetId) ?? null };
  }, [id, presetId]);
  if (state.loading && !state.data) return <Loading />;
  if (!state.data || (presetId && !state.data.preset)) return <ErrorView onRetry={state.reload} />;
  return <PresetForm currency={state.data.group.currency} preset={state.data.preset} groupId={id} onDone={close} />;
}

/** New or edit a group's chip stack (route /group/[id]/stack, with ?stack=<id> to edit). */
export function GroupStackEditScreen() {
  const { id, stack: stackId } = useLocalSearchParams<{ id: string; stack?: string }>();
  const state = useAsync(async () => (stackId ? ((await listGroupChipStacks(id)).find((s) => s.id === stackId) ?? null) : null), [id, stackId]);
  if (stackId && state.loading && !state.data) return <Loading />;
  if (stackId && !state.data) return <ErrorView onRetry={state.reload} />;
  return <ChipStackForm stack={state.data ?? null} groupId={id} onDone={close} />;
}
