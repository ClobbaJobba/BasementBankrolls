import { router } from 'expo-router';
import { ActionSheetIOS, Alert } from 'react-native';

import { blockUser, reportUser, unblockUser } from '../../api/account';
import type { GroupMember } from '../../api/types';

/** View profile, compare with me (the rivalry screen), block or unblock, or report another member (App Store rules require both). */
export function memberActions(m: GroupMember, isBlocked: boolean, onChange: () => void) {
  const options = ['View profile', 'Compare with me', isBlocked ? 'Unblock' : 'Block', 'Report', 'Cancel'];
  ActionSheetIOS.showActionSheetWithOptions(
    { title: m.displayName, options, cancelButtonIndex: 4, destructiveButtonIndex: isBlocked ? undefined : 2 },
    (index) => {
      if (index === 0) {
        router.push(`/user/${m.userId}`);
      } else if (index === 1) {
        router.push({ pathname: '/rival/[id]', params: { id: m.userId } });
      } else if (index === 2) {
        void (isBlocked ? unblockUser(m.userId) : blockUser(m.userId)).then(onChange, () =>
          Alert.alert('Something went wrong', 'Check your connection and try again.'),
        );
      } else if (index === 3) {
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
    },
  );
}
