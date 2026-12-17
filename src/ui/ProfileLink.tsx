import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';

/** Opens someone's profile page. */
export function openProfile(userId: string) {
  router.push(`/user/${userId}`);
}

/**
 * Someone's name that opens their profile when tapped. With no userId (a deleted account,
 * a guest, an "Unknown Player"), it's plain text. Works inside other tappable cards: the
 * name takes the tap, the rest of the card keeps its own.
 */
export function ProfileLink({
  userId,
  name,
  style,
  children,
}: {
  userId: string | null | undefined;
  /** For the screen reader: "Open <name>'s profile". */
  name: string;
  style?: StyleProp<TextStyle>;
  children?: ReactNode;
}) {
  if (!userId) return <Text style={style}>{children ?? name}</Text>;
  return (
    <Text
      style={style}
      accessibilityRole="link"
      accessibilityLabel={`Open ${name}'s profile`}
      onPress={() => openProfile(userId)}
    >
      {children ?? name}
    </Text>
  );
}
