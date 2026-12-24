import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Share, StyleSheet, Text, View } from 'react-native';

import {
  approveJoinRequest,
  declineJoinRequest,
  getGroup,
  listJoinRequests,
  resetInviteToken,
  updateGroupSettings,
} from '../../api/groups';
import { toApiError } from '../../api/rpc';
import type { SessionStarters } from '../../api/types';
import { joinLink } from '../../lib/links';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { SectionTitle } from '../../ui/Card';
import { ChoiceRow } from '../../ui/ChoiceRow';
import { EmptyState } from '../../ui/EmptyState';
import { FormGroup } from '../../ui/FormGroup';
import { Pill } from '../../ui/Pill';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { colors, radius, space } from '../../ui/theme';
import { groupErrorText } from './messages';

const EDITORS: readonly SessionStarters[] = ['members', 'admins'];
const editorsLabel = (s: SessionStarters) => (s === 'members' ? 'Any member' : 'Owner and admins');

/**
 * Invite people (route /group/<id>/invite, owners and admins): the invite code big in a hero card with Share invite (a link and the code) and
 * New code, who can add presets and chips, then join requests with Approve and ✕.
 */
export function GroupInviteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useAsync(async () => {
    const [group, requests] = await Promise.all([getGroup(id), listJoinRequests(id)]);
    return { group, requests };
  }, [id]);
  const [busy, setBusy] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      void state.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) return <ErrorView onRetry={state.reload} />;
  const { group, requests } = state.data;
  const editors = (group.preset_editors as SessionStarters | undefined) ?? 'members';

  const fail = (e: unknown) => Alert.alert('Something went wrong', groupErrorText(toApiError(e).code));

  async function run(key: string, work: () => Promise<unknown>) {
    setBusy(key);
    try {
      await work();
      await state.reload();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  async function share() {
    await Share.share({
      message: `Join ${group.name} on Basement Bankrolls: ${joinLink(group.invite_token)}\n\nOr open the Games tab, tap + then Join, and enter ${group.invite_token}`,
    });
  }

  function newCode() {
    Alert.alert('Make a new invite code?', 'The old code and its link stop working.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Make new code', onPress: () => void run('code', () => resetInviteToken(group.id)) },
    ]);
  }

  function setEditors(next: SessionStarters) {
    if (next === editors) return;
    void run('editors', () =>
      updateGroupSettings(group.id, {
        name: group.name,
        currency: group.currency,
        sessionStarters: group.session_starters as SessionStarters,
        presetEditors: next,
      }),
    );
  }

  return (
    <Screen scroll>
      <Stack.Screen options={{ title: 'Invite people' }} />
      <View style={styles.hero}>
        <Text style={styles.label}>Invite code</Text>
        <Text style={styles.code} accessibilityLabel={`Invite code ${group.invite_token}`}>
          {group.invite_token}
        </Text>
        <Text style={styles.detail}>{`${group.name} · you approve who joins`}</Text>
        <View style={styles.buttons}>
          <View style={styles.flex}>
            <Button title="Share invite" onPress={share} />
          </View>
          <View style={styles.flex}>
            <Button title="New code" variant="secondary" onPress={newCode} busy={busy === 'code'} />
          </View>
        </View>
      </View>

      <SectionTitle>Presets and chips</SectionTitle>
      <FormGroup>
        <ChoiceRow
          label="Who can add presets and chips"
          options={EDITORS}
          value={editors}
          onChange={setEditors}
          format={editorsLabel}
        />
      </FormGroup>

      <SectionTitle>{requests.length > 0 ? `Join requests · ${requests.length}` : 'Join requests'}</SectionTitle>
      {requests.length === 0 ? (
        <EmptyState emoji="📬" title="No one waiting" text="Requests show up here." />
      ) : (
        <View style={styles.card}>
          {requests.map((r, i) => (
            <View key={r.userId} style={[styles.row, i > 0 && styles.divider]}>
              <Avatar name={r.displayName || r.username} size={38} />
              <View style={styles.names}>
                <Text style={styles.name} numberOfLines={1}>
                  {r.displayName || r.username}
                </Text>
                <Text style={styles.user} numberOfLines={1}>{`@${r.username}`}</Text>
              </View>
              <View style={styles.pair}>
                <Pill
                  title="Approve"
                  primary
                  busy={busy === r.userId}
                  onPress={() => void run(r.userId, () => approveJoinRequest(group.id, r.userId))}
                  label={`Approve ${r.displayName || r.username}`}
                />
                <Pill
                  title="✕"
                  onPress={() => void run(r.userId, () => declineJoinRequest(group.id, r.userId))}
                  label={`Decline ${r.displayName || r.username}`}
                />
              </View>
            </View>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    alignItems: 'center',
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  label: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  code: { color: colors.accent, fontSize: 40, fontWeight: '800', letterSpacing: 4, fontVariant: ['tabular-nums'], marginVertical: 4 },
  detail: { color: colors.muted, fontSize: 14 },
  buttons: { flexDirection: 'row', gap: space.sm, marginTop: space.md, alignSelf: 'stretch' },
  flex: { flex: 1 },
  card: {
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 2, paddingVertical: space.sm + 2 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  names: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  user: { color: colors.muted, fontSize: 13 },
  pair: { flexDirection: 'row', gap: space.xs + 2 },
});
