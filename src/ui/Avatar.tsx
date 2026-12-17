import { Image } from "expo-image";
import { StyleSheet, Text, View } from "react-native";

import { avatarUrl, type PictureBucket } from "../api/avatars";
import { colors } from "./theme";

/** "Lucas Williams" → "LW". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters =
    parts.length > 1
      ? parts[0][0] + parts[parts.length - 1][0]
      : (parts[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

/** A round profile picture (a person's, or a group's with bucket 'group-pictures'), or initials when there isn't one. */
export function Avatar({
  name,
  path,
  size = 40,
  bucket,
}: {
  name: string;
  path?: string | null;
  size?: number;
  bucket?: PictureBucket;
}) {
  const url = avatarUrl(path, bucket);
  const round = { width: size, height: size, borderRadius: size / 2 };
  if (url) {
    return (
      <Image
        source={{ uri: url }}
        style={[styles.base, round]}
        contentFit="cover"
        accessibilityLabel={`${name}'s picture`}
      />
    );
  }
  return (
    <View
      style={[styles.base, styles.empty, round]}
      accessibilityLabel={`${name}'s initials`}
    >
      <Text style={[styles.letters, { fontSize: size * 0.38 }]}>
        {initials(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  empty: { alignItems: "center", justifyContent: "center" },
  letters: { color: colors.accent, fontWeight: "800" },
});
