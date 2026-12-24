import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '../../lib/auth';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { colors, space } from '../../ui/theme';
import { loadAllRequests, requestCount } from '../people/FriendRequestsScreen';
import { SideMenu } from './SideMenu';

/** The gold + on the right of a tab's top bar. */
export interface TopBarAction {
  label: string;
  onPress(): void;
  /** A round search button just left of the + (Games: Find). */
  search?: () => void;
}

/**
 * The bar across the top of every main tab: your picture on the left (tap it for the side menu,
 * with a gold count when requests are waiting), the tab's name beside it, and an optional gold +
 * on the right for the tab's main action (Logs: New entry).
 */
export function TopBar({ title, action }: { title: string; action?: TopBarAction }) {
  const { profile } = useAuth();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const requests = useAsync(loadAllRequests, []);

  useFocusEffect(
    useCallback(() => {
      void requests.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const count = requestCount(requests.data);

  return (
    <View style={[styles.bar, { paddingTop: insets.top + space.sm }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={count ? `Open menu, ${count} requests waiting` : 'Open menu'}
        onPress={() => setOpen(true)}
        hitSlop={10}
        style={({ pressed }) => pressed && styles.pressed}
      >
        <Avatar name={profile?.display_name ?? '?'} path={profile?.avatar_url} size={38} />
        <View style={styles.menuDot}>
          <Text style={styles.menuGlyph}>≡</Text>
        </View>
        {count ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{count > 9 ? '9+' : String(count)}</Text>
          </View>
        ) : null}
      </Pressable>
      <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
        {title}
      </Text>
      {action?.search ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Search"
          onPress={action.search}
          hitSlop={8}
          style={({ pressed }) => [styles.searchButton, pressed && styles.pressed]}
        >
          <SymbolView name="magnifyingglass" size={18} tintColor={colors.accent} fallback={<Text style={styles.searchGlyph}>⌕</Text>} />
        </Pressable>
      ) : null}
      {action ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action.label}
          onPress={action.onPress}
          hitSlop={8}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
        >
          <Text style={styles.actionGlyph}>+</Text>
        </Pressable>
      ) : null}
      <SideMenu
        open={open}
        onClose={() => {
          setOpen(false);
          void requests.reload();
        }}
        requestCount={count}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md,
    paddingBottom: space.sm,
    backgroundColor: colors.background,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  pressed: { opacity: 0.6 },
  menuDot: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuGlyph: { color: colors.text, fontSize: 13, lineHeight: 15, fontWeight: '700' },
  badge: {
    position: 'absolute',
    top: -5,
    right: -7,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: colors.background, fontSize: 11, fontWeight: '800' },
  searchButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchGlyph: { color: colors.accent, fontSize: 20 },
  action: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  actionGlyph: { color: colors.background, fontSize: 26, lineHeight: 28, fontWeight: '800' },
  title: { flex: 1, color: colors.text, fontSize: 24, fontWeight: '800' },
});
