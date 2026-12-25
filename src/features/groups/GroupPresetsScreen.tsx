import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import { getGroup, getMyGroupRole, updateGroupSettings } from '../../api/groups';
import { toApiError } from '../../api/rpc';
import type { SessionStarters } from '../../api/types';
import { useAuth } from '../../lib/auth';
import { useAsync } from '../../lib/useAsync';
import { ChoiceRow } from '../../ui/ChoiceRow';
import { FormGroup } from '../../ui/FormGroup';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { GroupPresetsTab } from './GroupPresetsTab';
import { groupErrorText } from './messages';

const EDITORS: readonly SessionStarters[] = ['members', 'admins'];
const editorsLabel = (s: SessionStarters) => (s === 'members' ? 'Any member' : 'Owner and admins');

/**
 * A group's presets and chip stacks (route /group/<id>/presets), from Manage, or a member's •••
 * menu. Owners and admins also pick who can add them here, saved as soon as they choose.
 */
export function GroupPresetsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const state = useAsync(async () => {
    const [group, role] = await Promise.all([getGroup(id), getMyGroupRole(id)]);
    return { group, role };
  }, [id]);
  const [saving, setSaving] = useState(false);

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) return <ErrorView onRetry={state.reload} />;
  const { group, role } = state.data;
  const editors = (group.preset_editors as SessionStarters | undefined) ?? 'members';

  async function setEditors(next: SessionStarters) {
    if (next === editors || saving) return;
    setSaving(true);
    try {
      await updateGroupSettings(group.id, {
        name: group.name,
        currency: group.currency,
        sessionStarters: group.session_starters as SessionStarters,
        presetEditors: next,
      });
      await state.reload();
    } catch (e) {
      Alert.alert('Something went wrong', groupErrorText(toApiError(e).code));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen scroll>
      {role === 'owner' || role === 'admin' ? (
        <FormGroup>
          <ChoiceRow label="Who can add these" options={EDITORS} value={editors} onChange={(v) => void setEditors(v)} format={editorsLabel} />
        </FormGroup>
      ) : null}
      <GroupPresetsTab group={group} myId={profile?.id} role={role ?? undefined} />
    </Screen>
  );
}
