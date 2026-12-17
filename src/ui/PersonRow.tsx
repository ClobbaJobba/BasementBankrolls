import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from './Avatar';
import { colors, radius, space } from './theme';

/** A person in a list: picture, name, @username, and something on the right (a role, a badge). */
export function PersonRow({
  name,
  username,
  avatarPath,
  right,
  onPress,
  label,
}: {
  name: string;
  username?: string;
  avatarPath?: string | null;
  right?: string;
  onPress?: () => void;
  label?: string;
}) {
  const body = (
    <>
      <Avatar name={name} path={avatarPath} size={40} />
      <View style={styles.names}>
        <Text style={styles.name} numberOfLines={1}>
          {name}
        </Text>
        {username ? <Text style={styles.username}>@{username}</Text> : null}
      </View>
      {right ? <Text style={styles.right}>{right}</Text> : null}
    </>
  );
  if (!onPress) return <View style={styles.row}>{body}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label ?? name} onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pressed: { opacity: 0.8 },
  names: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 17, fontWeight: '600' },
  username: { color: colors.muted, fontSize: 14 },
  right: { color: colors.muted, fontSize: 14 },
});
