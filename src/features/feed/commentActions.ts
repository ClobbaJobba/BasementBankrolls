import { Alert } from 'react-native';

import { blockUser, reportUser } from '../../api/account';
import type { PostComment } from '../../api/feed';

/**
 * Long-press options for a comment: report it or block whoever wrote it (anyone else's), and
 * delete it if you may. Undefined when there's nothing you can do. Comments can be deleted
 * later, so the report carries what it said.
 */
export function commentOptions(
  c: Pick<PostComment, 'id' | 'userId' | 'name' | 'username' | 'body' | 'canDelete'>,
  myId: string | undefined,
  on: { onDelete(): void; onBlocked(): void },
): (() => void) | undefined {
  const others = myId !== undefined && c.userId !== myId;
  if (!others && !c.canDelete) return undefined;
  const who = c.username ? `@${c.username}` : c.name;
  return () =>
    Alert.alert('Comment', undefined, [
      ...(others
        ? [
            { text: 'Report comment', onPress: () => report(c) },
            { text: `Block ${who}`, style: 'destructive' as const, onPress: () => confirmBlock(who, c.userId, on.onBlocked) },
          ]
        : []),
      ...(c.canDelete ? [{ text: 'Delete comment', style: 'destructive' as const, onPress: on.onDelete }] : []),
      { text: 'Cancel', style: 'cancel' as const },
    ]);
}

function report(c: Pick<PostComment, 'id' | 'userId' | 'body'>) {
  Alert.prompt('Report this comment', "What's wrong with it? We'll review it.", [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Send report',
      onPress: (reason?: string) => {
        if (!reason?.trim()) return;
        reportUser(c.userId, `Comment ${c.id} "${c.body}": ${reason.trim()}`.slice(0, 1000)).then(
          () => Alert.alert('Thanks', 'Your report was sent.'),
          () => Alert.alert("Couldn't send the report", 'Check your connection and try again.'),
        );
      },
    },
  ]);
}

function confirmBlock(who: string, userId: string, onBlocked: () => void) {
  Alert.alert(`Block ${who}?`, "You won't see each other's comments, and they can't follow you or join groups you own. Undo it in Settings.", [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Block',
      style: 'destructive',
      onPress: () => void blockUser(userId).then(onBlocked, () => Alert.alert("Couldn't block them", 'Check your connection and try again.')),
    },
  ]);
}
