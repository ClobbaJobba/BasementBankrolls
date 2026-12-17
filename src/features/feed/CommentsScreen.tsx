import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { addPostComment, deletePostComment, getPostComments, type PostComment } from '../../api/feed';
import { toApiError } from '../../api/rpc';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { ProfileLink } from '../../ui/ProfileLink';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { TextField } from '../../ui/TextField';
import { colors, space } from '../../ui/theme';
import { Body } from '../../ui/Title';
import { postDate } from './PostParts';

export const COMMENT_MAX = 500;

/** A post's comments, oldest first, with a box to add yours. Long-press one of yours to delete it. */
export function CommentsScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const comments = useAsync(() => getPostComments(key), [key]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [added, setAdded] = useState<PostComment[]>([]);
  const [removed, setRemoved] = useState<Set<string>>(new Set());

  if (comments.loading && !comments.data) return <Loading />;
  if (!comments.data) return <ErrorView onRetry={comments.reload} />;
  const list = [...comments.data, ...added.filter((a) => !comments.data!.some((c) => c.id === a.id))].filter((c) => !removed.has(c.id));

  async function send() {
    if (!draft.trim() || sending) return;
    setSending(true);
    try {
      const comment = await addPostComment(key, draft);
      setAdded((a) => [...a, comment]);
      setDraft('');
    } catch (e) {
      Alert.alert(
        "Couldn't post your comment",
        toApiError(e).code === 'text_too_long' ? `Keep it under ${COMMENT_MAX} characters.` : 'Please try again.',
      );
    } finally {
      setSending(false);
    }
  }

  function remove(c: PostComment) {
    Alert.alert('Delete this comment?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deletePostComment(c.id);
            setRemoved((r) => new Set(r).add(c.id));
          } catch {
            Alert.alert("Couldn't delete the comment", 'Please try again.');
          }
        },
      },
    ]);
  }

  return (
    <Screen scroll>
      {list.length === 0 ? <Body muted>No comments yet. Say something nice (or not).</Body> : null}
      {list.map((c) => (
        <View key={c.id} style={styles.comment}>
          <Avatar name={c.name} path={c.avatar} size={36} />
          <View style={styles.text}>
            <Text style={styles.meta}>
              <ProfileLink userId={c.userId} name={c.name} style={styles.name}>
                {c.username ?? c.name}
              </ProfileLink>
              {`  ${postDate(c.createdAt)}`}
            </Text>
            <Text
              style={styles.body}
              onLongPress={c.canDelete ? () => remove(c) : undefined}
              accessibilityHint={c.canDelete ? 'Long press to delete' : undefined}
            >
              {c.body}
            </Text>
          </View>
        </View>
      ))}
      <TextField label="Add a comment" placeholder="Write a comment" value={draft} onChangeText={setDraft} multiline maxLength={COMMENT_MAX} />
      <Button title="Post comment" onPress={send} busy={sending} disabled={!draft.trim()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  comment: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  text: { flex: 1, gap: 2 },
  meta: { color: colors.muted, fontSize: 13 },
  name: { color: colors.text, fontWeight: '700', fontSize: 15 },
  body: { color: colors.text, fontSize: 16, lineHeight: 22 },
});
