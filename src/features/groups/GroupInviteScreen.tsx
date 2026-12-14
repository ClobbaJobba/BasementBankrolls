import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Share, StyleSheet, View } from 'react-native';

import { approveJoinRequest, declineJoinRequest, getGroup, listJoinRequests, resetInviteToken } from '../../api/groups';
import { toApiError } from '../../api/rpc';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Card, Row, SectionTitle } from '../../ui/Card';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { space } from '../../ui/theme';
import { Body } from '../../ui/Title';
import { groupErrorText } from './messages';

/** Invite people (route /group/<id>/invite, owners and admins): the invite code at the top, then join requests. */
export function GroupInviteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useAsync(async () => {
    const [group, requests] = await Promise.all([getGroup(id), listJoinRequests(id)]);
    return { group, requests };
  }, [id]);
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void state.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) return <ErrorView onRetry={state.reload} />;
  const { group, requests } = state.data;

  async function invite() {
    await Share.share({
      message: `Join ${group.name} on Basement Bankrolls: open the Groups tab, tap Join a group and enter ${group.invite_token}`,
    });
  }

  function answer(userId: string, approve: boolean) {
    (approve ? approveJoinRequest(group.id, userId) : declineJoinRequest(group.id, userId)).then(state.reload, (e: unknown) =>
      Alert.alert('Something went wrong', groupErrorText(toApiError(e).code)),
    );
  }

  function newCode() {
    Alert.alert('Make a new invite code?', 'The old code stops working.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Make new code',
        onPress: async () => {
          setBusy(true);
          try {
            await resetInviteToken(group.id);
            await state.reload();
          } catch (e) {
            Alert.alert('Something went wrong', groupErrorText(toApiError(e).code));
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  }

  return (
    <Screen scroll>
      <Stack.Screen options={{ title: 'Invite people' }} />
      <Card onPress={invite} label={`Share invite code ${group.invite_token}`}>
        <Row left="Invite code" sub="Tap to share. New people still need your approval." right={group.invite_token} />
      </Card>
      <Button title="Make a new invite code" variant="secondary" onPress={newCode} busy={busy} />
      <SectionTitle>{`Join requests (${requests.length})`}</SectionTitle>
      {requests.length === 0 ? <Body muted>No one is waiting to join.</Body> : null}
      {requests.map((r) => (
        <Card key={r.userId}>
          <Row left={r.displayName} sub={`@${r.username} wants to join`} />
          <View style={styles.actions}>
            <View style={styles.flex}>
              <Button title="Approve" onPress={() => answer(r.userId, true)} />
            </View>
            <View style={styles.flex}>
              <Button title="Decline" variant="secondary" onPress={() => answer(r.userId, false)} />
            </View>
          </View>
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: space.sm },
  flex: { flex: 1 },
});
