import { router } from 'expo-router';
import { ActionSheetIOS, Alert } from 'react-native';

import { blockUser, reportUser, unblockUser } from '../../api/account';
import { removeGroupMember } from '../../api/groups';
import { toApiError } from '../../api/rpc';
import type { GroupMember, GroupRole } from '../../api/types';
import { groupErrorText } from './messages';

/** The owner can remove anyone else; an admin can remove members, not other admins. */
export function canRemoveMember(mine: GroupRole | undefined, theirs: GroupRole): boolean {
  if (theirs === 'owner') return false;
  return mine === 'owner' || (mine === 'admin' && theirs === 'member');
}

/** Asks how to remove someone: they can ask to join again, or the invite code stops working for them. */
function confirmRemove(m: GroupMember, group: { id: string; name: string }, onChange: () => void) {
  const remove = (ban: boolean) =>
    void removeGroupMember(group.id, m.userId, ban).then(onChange, (e: unknown) =>
      Alert.alert(`Couldn't remove ${m.displayName}`, groupErrorText(toApiError(e).code)),
    );
  Alert.alert(`Remove ${m.displayName} from ${group.name}?`, "Their past results stay in the group's history. They aren't told.", [
    { text: 'Remove', style: 'destructive', onPress: () => remove(false) },
    { text: "Remove and don't let them rejoin", style: 'destructive', onPress: () => remove(true) },
    { text: 'Cancel', style: 'cancel' },
  ]);
}

/**
 * View profile, their history in the group, compare with me (the rivalry screen), block or
 * unblock, or report another member (App Store rules require both), and remove them if you may.
 */
export function memberActions(m: GroupMember, isBlocked: boolean, onChange: () => void, group: { id: string; name: string }, canRemove = false, seesHistory = true) {
  const actions: { label: string; run(): void }[] = [
    { label: 'View profile', run: () => router.push(`/user/${m.userId}`) },
    // A discreet group can keep their results from you.
    ...(seesHistory ? [{ label: 'Sessions in this group', run: () => router.push(`/group/${group.id}/history?user=${m.userId}`) }] : []),
    { label: 'Compare with me', run: () => router.push({ pathname: '/rival/[id]', params: { id: m.userId } }) },
    {
      label: isBlocked ? 'Unblock' : 'Block',
      run: () =>
        void (isBlocked ? unblockUser(m.userId) : blockUser(m.userId)).then(onChange, () =>
          Alert.alert('Something went wrong', 'Check your connection and try again.'),
        ),
    },
    { label: 'Report', run: () => report(m) },
  ];
  if (canRemove) actions.push({ label: 'Remove from group', run: () => confirmRemove(m, group, onChange) });
  const red = actions.flatMap((a, i) => (a.label === 'Block' || a.label === 'Remove from group' ? [i] : []));
  ActionSheetIOS.showActionSheetWithOptions(
    {
      title: m.displayName,
      options: [...actions.map((a) => a.label), 'Cancel'],
      cancelButtonIndex: actions.length,
      destructiveButtonIndex: red,
    },
    (index) => actions[index]?.run(),
  );
}

function report(m: GroupMember) {
  Alert.prompt(`Report ${m.displayName}`, "What happened? We'll review it.", [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Send report',
      onPress: (reason?: string) => {
        if (!reason?.trim()) return;
        reportUser(m.userId, reason).then(
          () => Alert.alert('Thanks', 'Your report was sent.'),
          () => Alert.alert("Couldn't send the report", 'Check your connection and try again.'),
        );
      },
    },
  ]);
}
