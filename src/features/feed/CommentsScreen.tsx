import { router, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  Alert,
  Animated,
  Keyboard,
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { addPostComment, deletePostComment, getPostComments, toggleCommentLike, type PostComment } from '../../api/feed';
import { toApiError } from '../../api/rpc';
import { OFFENSIVE_TEXT } from '../../lib/offensive';
import { useAuth } from '../../lib/auth';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { ProfileLink } from '../../ui/ProfileLink';
import { ErrorView, Loading } from '../../ui/StateViews';
import { colors, radius, space } from '../../ui/theme';
import { commentOptions } from './commentActions';
import { postDate } from './PostParts';

export const COMMENT_MAX = 500;

/**
 * The group's members first, then everyone else, each oldest first. With only one kind there's
 * no heading.
 */
export function commentSections(comments: PostComment[]): { title: string | null; comments: PostComment[] }[] {
  const members = comments.filter((c) => c.isMember);
  const others = comments.filter((c) => !c.isMember);
  if (members.length === 0 || others.length === 0) return comments.length > 0 ? [{ title: null, comments }] : [];
  const name = others.every((c) => c.isFollower) ? 'Followers' : 'Everyone else';
  return [
    { title: `Members · ${members.length}`, comments: members },
    { title: `${name} · ${others.length}`, comments: others },
  ];
}

/**
 * A post's comments in a sheet over the feed (like Instagram's): the comments scroll above,
 * and the box to write yours stays at the bottom with a gold send button, so you can read
 * everyone else's while you type. Long-press a comment to report
 * it, block whoever wrote it, or delete it if you may.
 *
 * The screen is a see-through modal that fills the window, and draws the sheet itself: a
 * dimmed backdrop (tap it to close) above a panel 65% of the window tall. Because the
 * modal fills the window, KeyboardAvoidingView measures the keyboard correctly: when it
 * opens, the backdrop shrinks first, then the comment list, and the text box sits right on
 * top of the keyboard. The backdrop never shrinks past the status bar plus a strip, so
 * there is always somewhere to tap; the sheet also closes with its X or by dragging its top down.
 */
export function CommentsScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const { profile } = useAuth();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  // With the keyboard up, the home-indicator gap is under the keyboard: don't add it again.
  const [keyboardUp, setKeyboardUp] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardWillShow', () => setKeyboardUp(true));
    const hide = Keyboard.addListener('keyboardWillHide', () => setKeyboardUp(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  const comments = useAsync(() => getPostComments(key), [key]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [added, setAdded] = useState<PostComment[]>([]);
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  // Likes you've changed since the comments loaded.
  const [likes, setLikes] = useState<Record<string, { liked: boolean; likes: number }>>({});
  const list = useRef<ComponentRef<typeof ScrollView>>(null);

  // Dragging the sheet's top (grabber, title) down far enough closes it; a short drag springs back.
  const [drag] = useState(() => new Animated.Value(0));
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_, g) => drag.setValue(Math.max(0, g.dy)),
        onPanResponderRelease: (_, g) => {
          if (g.dy > 100 || g.vy > 1) {
            Keyboard.dismiss();
            router.back();
          } else {
            Animated.spring(drag, { toValue: 0, useNativeDriver: true }).start();
          }
        },
        onPanResponderTerminate: () => Animated.spring(drag, { toValue: 0, useNativeDriver: true }).start(),
      }),
    [drag],
  );
  const close = () => {
    Keyboard.dismiss();
    router.back();
  };

  const loaded = comments.data ?? [];
  const shown = [...loaded, ...added.filter((a) => !loaded.some((c) => c.id === a.id))].filter((c) => !removed.has(c.id));
  const sections = commentSections(shown);
  const canSend = draft.trim().length > 0 && !sending;

  async function send() {
    if (!canSend) return;
    setSending(true);
    try {
      const comment = await addPostComment(key, draft);
      setAdded((a) => [...a, comment]);
      setDraft('');
      // A member's comment joins the others at the top; anyone else's lands at the end.
      if (!comment.isMember || shown.every((c) => c.isMember)) setTimeout(() => list.current?.scrollToEnd({ animated: true }), 50);
    } catch (e) {
      const code = toApiError(e).code;
      if (code === 'follow_to_comment') Alert.alert('Follow to comment', 'Follow this group from its page, then you can comment on its nights.');
      else if (code === 'offensive_words') Alert.alert("Couldn't post your comment", OFFENSIVE_TEXT);
      else Alert.alert("Couldn't post your comment", code === 'text_too_long' ? `Keep it under ${COMMENT_MAX} characters.` : 'Please try again.');
    } finally {
      setSending(false);
    }
  }

  async function like(c: PostComment) {
    const was = likes[c.id] ?? { liked: !!c.liked, likes: c.likes ?? 0 };
    setLikes((l) => ({ ...l, [c.id]: { liked: !was.liked, likes: Math.max(0, was.likes + (was.liked ? -1 : 1)) } }));
    try {
      const now = await toggleCommentLike(c.id);
      setLikes((l) => ({ ...l, [c.id]: { liked: !!now.liked, likes: now.likes ?? 0 } }));
    } catch {
      setLikes((l) => ({ ...l, [c.id]: was }));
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
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* Never shrinks under the status bar plus a strip to tap, so the sheet can always be closed. */}
      <Pressable
        style={[styles.backdrop, { minHeight: insets.top + space.xl }]}
        onPress={close}
        accessibilityRole="button"
        accessibilityLabel="Close comments"
      />
      <Animated.View style={[styles.sheet, { height: Math.round(windowHeight * 0.65), transform: [{ translateY: drag }] }]}>
        <View style={styles.top} {...pan.panHandlers}>
          <View style={styles.grabber} />
          <Text style={styles.heading} accessibilityRole="header">
            Comments
          </Text>
          <Pressable onPress={close} style={styles.close} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
            <SymbolView name="xmark" size={16} weight="semibold" tintColor={colors.muted} fallback={<Text style={styles.closeGlyph}>✕</Text>} />
          </Pressable>
        </View>
        {comments.loading && !comments.data ? (
          <Loading />
        ) : !comments.data ? (
          <ErrorView onRetry={comments.reload} />
        ) : (
          <ScrollView
            ref={list}
            style={styles.list}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          >
            {shown.length === 0 ? <Text style={styles.empty}>No comments yet. Start the conversation.</Text> : null}
            {sections.map((section) => (
              <View key={section.title ?? 'all'} style={styles.section}>
                {section.title ? (
                  <Text style={styles.sectionTitle} accessibilityRole="header">
                    {section.title}
                  </Text>
                ) : null}
                {section.comments.map((c) => {
                  const { liked, likes: count } = likes[c.id] ?? { liked: !!c.liked, likes: c.likes ?? 0 };
                  const options = commentOptions(c, profile?.id, {
                    onDelete: () => remove(c),
                    onBlocked: () => setRemoved((r) => new Set([...r, ...shown.filter((x) => x.userId === c.userId).map((x) => x.id)])),
                  });
                  return (
                    <Pressable
                      key={c.id}
                      style={styles.comment}
                      onLongPress={options}
                      accessibilityHint={options ? 'Long press for options' : undefined}
                    >
                      <Avatar name={c.name} path={c.avatar} size={36} />
                      <View style={styles.text}>
                        <View style={styles.metaLine}>
                          <Text style={styles.meta}>
                            <ProfileLink userId={c.userId} name={c.name} style={styles.name}>
                              {c.username ?? c.name}
                            </ProfileLink>
                            {`  ${postDate(c.createdAt)}`}
                          </Text>
                          {section.title && c.isMember ? <Badge title="Member" /> : null}
                        </View>
                        <Text style={styles.body}>{c.body}</Text>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${liked ? 'Unlike' : 'Like'} ${c.username ?? c.name}'s comment, ${count} ${count === 1 ? 'like' : 'likes'}`}
                        onPress={() => void like(c)}
                        hitSlop={10}
                        style={styles.like}
                      >
                        <SymbolView
                          name={liked ? 'heart.fill' : 'heart'}
                          size={15}
                          tintColor={liked ? colors.loss : colors.muted}
                          fallback={<Text style={styles.likes}>{liked ? '♥' : '♡'}</Text>}
                        />
                        {count > 0 ? <Text style={styles.likes}>{count}</Text> : null}
                      </Pressable>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </ScrollView>
        )}
        <View style={[styles.composer, { paddingBottom: keyboardUp ? space.sm : Math.max(insets.bottom, space.sm) }]}>
          <Avatar name={profile?.display_name ?? 'You'} path={profile?.avatar_url} size={36} />
          <View style={styles.pill}>
            <TextInput
              style={styles.input}
              placeholder="Add a comment…"
              placeholderTextColor={colors.muted}
              value={draft}
              onChangeText={setDraft}
              multiline
              maxLength={COMMENT_MAX}
              accessibilityLabel="Add a comment"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send comment"
              accessibilityState={{ disabled: !canSend, busy: sending }}
              disabled={!canSend}
              onPress={send}
              hitSlop={8}
              style={({ pressed }) => [styles.send, !canSend && styles.sendOff, pressed && styles.pressed]}
            >
              <SymbolView name="arrow.up" size={18} weight="bold" tintColor={colors.background} fallback={<Text style={styles.sendGlyph}>↑</Text>} />
            </Pressable>
          </View>
        </View>
      </Animated.View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  // Fills what the sheet doesn't use, and gives way to the keyboard first, down to its minHeight.
  backdrop: { flex: 1 },
  top: { paddingBottom: space.xs },
  close: { position: 'absolute', right: space.md, top: space.md, padding: 4 },
  closeGlyph: { color: colors.muted, fontSize: 16 },
  sheet: {
    flexShrink: 1,
    minHeight: 220,
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    overflow: 'hidden',
  },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: colors.border, marginTop: space.sm },
  heading: { color: colors.text, fontSize: 17, fontWeight: '700', textAlign: 'center', paddingTop: space.sm, paddingBottom: space.sm },
  list: { flex: 1, minHeight: 0 },
  listContent: { paddingHorizontal: space.md, paddingVertical: space.sm, gap: space.md },
  empty: { color: colors.muted, textAlign: 'center', paddingVertical: space.lg },
  comment: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  text: { flex: 1, gap: 2 },
  section: { gap: space.md },
  sectionTitle: { color: colors.muted, fontSize: 12.5, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  metaLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  like: { alignItems: 'center', gap: 2, minWidth: 28, paddingTop: 4 },
  likes: { color: colors.muted, fontSize: 12.5, fontVariant: ['tabular-nums'] },
  meta: { color: colors.muted, fontSize: 13 },
  name: { color: colors.text, fontWeight: '700', fontSize: 14 },
  body: { color: colors.text, fontSize: 16, lineHeight: 22 },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingTop: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  pill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.background,
    paddingLeft: space.md,
    paddingRight: 4,
    paddingVertical: 4,
    minHeight: 44,
  },
  input: { flex: 1, color: colors.text, fontSize: 16, maxHeight: 120, paddingVertical: 8 },
  send: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  sendOff: { opacity: 0.4 },
  pressed: { opacity: 0.7 },
  sendGlyph: { color: colors.background, fontSize: 18, fontWeight: '800' },
});
