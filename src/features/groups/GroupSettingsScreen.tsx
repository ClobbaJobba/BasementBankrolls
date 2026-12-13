import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Text } from 'react-native';

import {
  getGroup,
  leaveGroup,
  listGroupMembers,
  resetInviteToken,
  setMemberRole,
  updateGroupSettings,
} from '../../api/groups';
import { toApiError } from '../../api/rpc';
import type { Group, GroupMember, SessionStarters } from '../../api/types';
import { useAuth } from '../../lib/auth';
import { COMMON_CURRENCIES } from '../../lib/currencies';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Card, Row, SectionTitle } from '../../ui/Card';
import { Chips } from '../../ui/Chips';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { TextField } from '../../ui/TextField';
import { colors } from '../../ui/theme';
import { groupErrorText } from './messages';

const STARTERS: readonly SessionStarters[] = ['members', 'admins'];
const startersLabel = (s: SessionStarters) => (s === 'members' ? 'Any member' : 'Owner and admins');

export function GroupSettingsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const state = useAsync(async () => {
    const [group, members] = await Promise.all([getGroup(id), listGroupMembers(id)]);
    return { group, members };
  }, [id]);

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) return <ErrorView onRetry={state.reload} />;
  return <SettingsForm group={state.data.group} members={state.data.members} myId={profile?.id} reload={state.reload} />;
}

function SettingsForm({
  group,
  members,
  myId,
  reload,
}: {
  group: Group;
  members: GroupMember[];
  myId: string | undefined;
  reload(): Promise<void>;
}) {
  const [name, setName] = useState(group.name);
  const [currency, setCurrency] = useState(group.currency);
  const [starters, setStarters] = useState<SessionStarters>(group.session_starters as SessionStarters);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const myRole = members.find((m) => m.userId === myId)?.role;
  const canManage = myRole === 'owner' || myRole === 'admin';
  const isOwner = myRole === 'owner';

  async function run(action: () => Promise<unknown>, done?: string) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      if (done) setMessage(done);
      await reload();
    } catch (e) {
      setMessage(groupErrorText(toApiError(e).code));
    } finally {
      setBusy(false);
    }
  }

  function confirmLeave() {
    Alert.alert('Leave this group?', 'Your past results stay in the group history.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Leave',
        style: 'destructive',
        onPress: () =>
          void run(async () => {
            await leaveGroup(group.id);
            router.replace('/');
          }),
      },
    ]);
  }

  return (
    <Screen scroll>
      <Stack.Screen options={{ title: 'Group settings', headerShown: true }} />
      {canManage ? (
        <>
          <TextField label="Group name" value={name} onChangeText={setName} maxLength={60} />
          <Chips
            label="Currency"
            options={COMMON_CURRENCIES}
            value={currency as (typeof COMMON_CURRENCIES)[number]}
            onChange={setCurrency}
          />
          <Chips label="Who can start sessions" options={STARTERS} value={starters} onChange={setStarters} format={startersLabel} />
          <Button
            title="Save"
            busy={busy}
            onPress={() =>
              void run(() => updateGroupSettings(group.id, { name, currency, sessionStarters: starters }), 'Saved.')
            }
          />
          <Button
            title="Make a new invite link"
            variant="secondary"
            onPress={() => void run(() => resetInviteToken(group.id), 'New invite link made. The old one no longer works.')}
          />
        </>
      ) : (
        <Card>
          <Row left="Currency" right={group.currency} />
          <Row left="Who can start sessions" right={startersLabel(group.session_starters as SessionStarters)} />
        </Card>
      )}
      {message ? <Text style={{ color: colors.muted }}>{message}</Text> : null}

      {isOwner ? (
        <>
          <SectionTitle>Admins</SectionTitle>
          <Card>
            {members
              .filter((m) => m.role !== 'owner')
              .map((m) => (
                <Chips
                  key={m.userId}
                  label={`${m.displayName} (@${m.username})`}
                  options={['member', 'admin'] as const}
                  value={m.role === 'admin' ? 'admin' : 'member'}
                  onChange={(role) => void run(() => setMemberRole(group.id, m.userId, role))}
                  format={(r) => (r === 'admin' ? 'Admin' : 'Member')}
                />
              ))}
          </Card>
        </>
      ) : null}

      <Button title="Leave group" variant="danger" onPress={confirmLeave} />
    </Screen>
  );
}
