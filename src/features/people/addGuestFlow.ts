import { ActionSheetIOS, Alert } from 'react-native';

import { addGuest } from '../../api/guests';
import { toApiError } from '../../api/rpc';
import { OFFENSIVE_TEXT } from '../../lib/offensive';

/** Asks for a guest's name (starting from `initial`) and adds them to the group. Resolves to the guest's id, or null if cancelled. */
export function promptGuestName(groupId: string, groupName: string, initial = ''): Promise<string | null> {
  return new Promise((resolve) => {
    Alert.prompt(
      'Add a guest',
      `Someone at the table without an account. They're tracked in ${groupName}, and can be merged into their account if they join later.`,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
        {
          text: 'Add',
          onPress: (value?: string) => {
            const name = (value ?? '').trim();
            if (!name) {
              resolve(null);
              return;
            }
            addGuest(groupId, name).then(resolve, (e: unknown) => {
              const { code } = toApiError(e);
              Alert.alert(
                "Couldn't add the guest",
                code === 'invalid_name' ? 'Give them a name up to 40 characters.' : code === 'offensive_words' ? OFFENSIVE_TEXT : 'Check your connection and try again.',
              );
              resolve(null);
            });
          },
        },
      ],
      'plain-text',
      initial,
    );
  });
}

/** Picks one of your groups for a new guest (skipping the question when there's only one), then asks for the name. */
export function addGuestToOneOfMyGroups(groups: { id: string; name: string }[], initial = ''): Promise<string | null> {
  if (groups.length === 0) {
    Alert.alert('Join a group first', 'Guests are tracked in a group. Create or join one on the Games tab.');
    return Promise.resolve(null);
  }
  if (groups.length === 1) return promptGuestName(groups[0].id, groups[0].name, initial);
  return new Promise((resolve) => {
    const options = [...groups.map((g) => g.name), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Which group is the guest in?', options, cancelButtonIndex: groups.length },
      (i) => {
        const g = groups[i];
        if (!g) resolve(null);
        else void promptGuestName(g.id, g.name, initial).then(resolve);
      },
    );
  });
}
