import { SymbolView, type SFSymbol } from 'expo-symbols';
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Animated, Dimensions, Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '../../lib/auth';
import { PRIVACY_POLICY_URL } from '../../lib/links';
import { Avatar } from '../../ui/Avatar';
import { colors, space } from '../../ui/theme';

const WIDTH = Math.min(340, Math.round(Dimensions.get('window').width * 0.82));

/** One line of the menu: an icon, a title (and an optional line under it), a count, and a chevron. */
function MenuItem({
  symbol,
  fallback,
  title,
  sub,
  badge,
  chevron = true,
  onPress,
}: {
  symbol: SFSymbol;
  fallback: string;
  title: string;
  sub?: string;
  badge?: number;
  chevron?: boolean;
  onPress(): void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge ? `${title}, ${badge} waiting` : title}
      onPress={onPress}
      style={({ pressed }) => [styles.item, pressed && styles.pressed]}
    >
      <SymbolView name={symbol} size={22} tintColor={colors.text} fallback={<Text style={styles.fallback}>{fallback}</Text>} />
      <View style={styles.itemText}>
        <Text style={styles.itemTitle}>{title}</Text>
        {sub ? <Text style={styles.itemSub}>{sub}</Text> : null}
      </View>
      {badge ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge > 99 ? '99+' : String(badge)}</Text>
        </View>
      ) : null}
      {chevron ? <Text style={styles.chevron}>›</Text> : null}
    </Pressable>
  );
}

/**
 * The menu that slides in from the left when you tap your picture on the top bar: your name with
 * View profile, then Requests and Settings, then Game Presets and Chip Denominations, then the privacy
 * policy and Sign out.
 */
export function SideMenu({ open, onClose, requestCount }: { open: boolean; onClose(): void; requestCount: number }) {
  const { profile, signOut } = useAuth();
  const insets = useSafeAreaInsets();
  const [slide] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (open) Animated.timing(slide, { toValue: 1, duration: 220, useNativeDriver: true }).start();
    else slide.setValue(0);
  }, [open, slide]);

  function go(href: Href) {
    onClose();
    router.push(href);
  }

  function confirmSignOut() {
    Alert.alert('Sign out?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: () => {
          onClose();
          void signOut();
        },
      },
    ]);
  }

  const translateX = slide.interpolate({ inputRange: [0, 1], outputRange: [-WIDTH, 0] });

  return (
    <Modal visible={open} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        <Animated.View style={[styles.backdrop, { opacity: slide }]}>
          <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Close menu" onPress={onClose} />
        </Animated.View>
        <Animated.View style={[styles.panel, { width: WIDTH, paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.md, transform: [{ translateX }] }]}>
          {profile ? (
            <View style={styles.me}>
              <Avatar name={profile.display_name} path={profile.avatar_url} size={56} />
              <View style={styles.meText}>
                <Text style={styles.name} numberOfLines={1}>
                  {profile.display_name}
                </Text>
                <Pressable accessibilityRole="link" accessibilityLabel="View profile" onPress={() => go(`/user/${profile.id}`)} hitSlop={8}>
                  <Text style={styles.viewProfile}>View profile</Text>
                </Pressable>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Close menu" onPress={onClose} hitSlop={12}>
                <SymbolView name="xmark" size={20} tintColor={colors.text} fallback={<Text style={styles.fallback}>✕</Text>} />
              </Pressable>
            </View>
          ) : null}

          <View style={styles.section}>
            <MenuItem symbol="tray" fallback="📥" title="Requests" badge={requestCount} onPress={() => go('/requests')} />
            <MenuItem symbol="gearshape" fallback="⚙︎" title="Settings" onPress={() => go('/settings')} />
          </View>
          <View style={styles.section}>
            <MenuItem symbol="square.grid.2x2" fallback="▦" title="Game Presets" sub="Your saved game setups, to share with friends" onPress={() => go('/presets')} />
            <MenuItem symbol="circle.grid.2x2" fallback="◎" title="Chip Denominations" sub="Your chip stacks and what each colour is worth" onPress={() => go('/chip-tool')} />
          </View>
          <View style={styles.section}>
            <MenuItem symbol="hand.raised" fallback="✋" title="Privacy policy" onPress={() => void Linking.openURL(PRIVACY_POLICY_URL)} />
          </View>
          <View style={styles.section}>
            <MenuItem symbol="rectangle.portrait.and.arrow.right" fallback="⎋" title="Sign out" chevron={false} onPress={confirmSignOut} />
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.55)' },
  panel: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.background,
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  me: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingBottom: space.md },
  meText: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 22, fontWeight: '800' },
  viewProfile: { color: colors.accent, fontSize: 16, fontWeight: '600' },
  section: { borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: space.sm },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12, paddingHorizontal: space.md },
  pressed: { backgroundColor: colors.surface },
  itemText: { flex: 1, gap: 2 },
  itemTitle: { color: colors.text, fontSize: 18, fontWeight: '600' },
  itemSub: { color: colors.muted, fontSize: 14 },
  fallback: { color: colors.text, fontSize: 20, width: 22, textAlign: 'center' },
  chevron: { color: colors.muted, fontSize: 22 },
  badge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: colors.background, fontSize: 12, fontWeight: '800' },
});
