import { SymbolView, type SFSymbol } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from './theme';

/** A small icon you can tap (an iPhone SF Symbol), with an optional gold count badge. */
export function IconButton({
  symbol,
  fallback,
  label,
  onPress,
  badge,
  size = 24,
  tint = colors.text,
}: {
  symbol: SFSymbol;
  /** A text glyph shown where SF Symbols aren't available. */
  fallback: string;
  label: string;
  onPress(): void;
  badge?: number;
  size?: number;
  /** The icon's color; the app's text color by default. */
  tint?: string;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={badge ? `${label}, ${badge} waiting` : label} onPress={onPress} hitSlop={12}>
      <SymbolView
        name={symbol}
        size={size}
        tintColor={tint}
        fallback={<Text style={[styles.fallback, { fontSize: size, color: tint }]}>{fallback}</Text>}
      />
      {badge ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge > 9 ? '9+' : String(badge)}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fallback: { color: colors.text },
  badge: {
    position: 'absolute',
    top: -6,
    right: -8,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: colors.background, fontSize: 11, fontWeight: '800' },
});
