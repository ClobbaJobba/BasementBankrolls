import { Alert } from 'react-native';

import { reportUser } from '../../api/account';
import { removePhoto } from '../../api/photos';

/**
 * Long-press options for a photo: remove it (your own, or any in a session you run), or
 * report it (anyone else's). Calls onChange after a removal.
 */
export function photoOptions(
  photo: { id: string; path: string; userId: string | null },
  me: { userId: string | null; isHost: boolean },
  onChange: () => void,
): (() => void) | undefined {
  const mine = photo.userId !== null && photo.userId === me.userId;
  const canRemove = mine || me.isHost;
  const canReport = !mine && photo.userId !== null;
  if (!canRemove && !canReport) return undefined;
  return () =>
    Alert.alert('Photo', undefined, [
      ...(canRemove
        ? [
            {
              text: 'Remove photo',
              style: 'destructive' as const,
              onPress: () =>
                void removePhoto(photo).then(onChange, () => Alert.alert("Couldn't remove the photo", 'Check your connection and try again.')),
            },
          ]
        : []),
      ...(canReport
        ? [
            {
              text: 'Report photo',
              onPress: () =>
                Alert.prompt('Report this photo', "What's wrong with it? We'll review it.", [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Send report',
                    onPress: (reason?: string) => {
                      if (!reason?.trim() || !photo.userId) return;
                      reportUser(photo.userId, `Photo ${photo.path}: ${reason.trim()}`.slice(0, 1000)).then(
                        () => Alert.alert('Thanks', 'Your report was sent.'),
                        () => Alert.alert("Couldn't send the report", 'Check your connection and try again.'),
                      );
                    },
                  },
                ]),
            },
          ]
        : []),
      { text: 'Cancel', style: 'cancel' as const },
    ]);
}
