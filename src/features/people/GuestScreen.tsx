import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ActionSheetIOS, Alert, StyleSheet, Text, View } from 'react-native';

import { getMyGroupRole, listGroupMembers } from '../../api/groups';
import { listMyGuests, mergeGuest } from '../../api/guests';
import { toApiError } from '../../api/rpc';
import { formatMoney, moneyTone } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { colors, radius, space } from '../../ui/theme';
import { Body } from '../../ui/Title';

/** What went wrong merging a guest, in words. */
export function mergeErrorMessage(code: string, detail: string | undefined, guestName: string, personName: string): string {
  switch (code) {
    case 'guest_in_live_session':
      return `${guestName} is still in a live session. End it first, then merge.`;
    case 'both_in_session':
      return `${guestName} and ${personName} both played ${detail ?? 'the same session'}, so they can't be the same person.`;
    case 'not_member':
      return `${personName} needs to join the group first.`;
    case 'not_allowed':
      return 'Only the group owner or admins can merge guests.';
    default:
      return 'Check your connection and try again.';
  }
}

/**
 * A guest's page (route /guest/<id>): their name, group, sessions and net there. The group's
 * owner and admins can merge the guest into a member's account once that person has joined:
 * every session moves over and the guest is removed.
 */
export function GuestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const guests = useAsync(listMyGuests, []);
  const guest = guests.data?.find((g) => g.id === id) ?? null;
  const groupId = guest?.groupId;
  const role = useAsync(async () => (groupId ? getMyGroupRole(groupId) : null), [groupId]);
  const members = useAsync(async () => (groupId ? listGroupMembers(groupId) : []), [groupId]);

  if (!guests.data) return guests.error ? <ErrorView onRetry={guests.reload} /> : <Loading />;
  if (!guest) return <ErrorView message="This guest has been merged into an account or removed." />;
  const g = guest;
  const canMerge = role.data === 'owner' || role.data === 'admin';
  const tone = moneyTone(g.resultCents);

  function merge() {
    const people = members.data ?? [];
    if (people.length === 0) return;
    const options = [...people.map((m) => `${m.displayName} (@${m.username})`), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: `Merge ${g.displayName} into…`,
        message: `Pick ${g.displayName}'s account. Everyone in ${g.groupName} is listed; ask them to join with the invite code if they're not here yet.`,
        options,
        cancelButtonIndex: people.length,
      },
      (i) => {
        const person = people[i];
        if (!person) return;
        Alert.alert(
          `Merge into ${person.displayName}?`,
          `${g.displayName}'s ${g.sessionsPlayed === 1 ? 'session' : `${g.sessionsPlayed} sessions`} and results move to ${person.displayName}'s account, and the guest is removed. This can't be undone.`,
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Merge',
              style: 'destructive',
              onPress: async () => {
                try {
                  await mergeGuest(g.id, person.userId);
                  router.replace(`/user/${person.userId}`);
                } catch (e) {
                  const err = toApiError(e);
                  Alert.alert("Couldn't merge", mergeErrorMessage(err.code, err.detail, g.displayName, person.displayName));
                }
              },
            },
          ],
        );
      },
    );
  }

  return (
    <Screen scroll>
      <Stack.Screen options={{ title: g.displayName }} />
      <View style={styles.top}>
        <Avatar name={g.displayName} size={72} />
        <View style={styles.topText}>
          <Text style={styles.name}>{g.displayName}</Text>
          <Text style={styles.sub}>{`Guest in ${g.groupName}`}</Text>
        </View>
      </View>
      <View style={styles.card}>
        <Text style={styles.label}>Sessions</Text>
        <Text style={styles.value}>{String(g.sessionsPlayed)}</Text>
        <Text style={styles.label}>Net</Text>
        <Text style={[styles.value, tone && { color: colors[tone] }]}>{formatMoney(g.resultCents, g.currency, { sign: true })}</Text>
      </View>
      <Body muted>
        {"Guests don't have an account. The host adds them to a session and enters their buy-ins and cash-out. If they make an account and join the group, their stats can be merged into it."}
      </Body>
      {canMerge ? <Button title="Merge into an account" onPress={merge} /> : null}
      {!canMerge && role.data ? <Body muted>The group owner or an admin can merge this guest into an account.</Body> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  topText: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 24, fontWeight: '800' },
  sub: { color: colors.muted, fontSize: 15 },
  card: {
    gap: 2,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  label: { color: colors.muted, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8 },
  value: { color: colors.text, fontSize: 20, fontWeight: '700', marginBottom: space.sm },
});
