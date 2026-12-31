import * as Linking from 'expo-linking';
import { router, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { AuthProvider, useAuth } from '../lib/auth';
import { joinCodeFrom } from '../lib/links';
import { usePush } from '../lib/usePush';
import { Button } from '../ui/Button';
import { ErrorView } from '../ui/StateViews';
import { colors } from '../ui/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

/**
 * The root of the app. Decides which screens exist right now:
 *  - signed out: only Sign in
 *  - signed in, but your profile couldn't be loaded (no signal, say): Try again
 *  - signed in but no username yet: only Choose username
 *  - fully set up: the main tabs
 * A join link opened before you're set up is kept, and picked up once you are.
 */
function RootNavigator() {
  const { loading, session, profile, profileState, refreshProfile, signOut } = useAuth();

  useEffect(() => {
    if (!loading) SplashScreen.hideAsync().catch(() => {});
  }, [loading]);

  const url = Linking.useLinkingURL();
  const ready = !loading && !!session && !!profile;
  const waitingCode = useRef<string | null>(null);
  useEffect(() => {
    // Only while signed out or picking a username: once you're set up, the router opens join/[code] by itself.
    if (!loading && !ready) waitingCode.current = joinCodeFrom(url) ?? waitingCode.current;
  }, [url, loading, ready]);
  useEffect(() => {
    if (!ready || !waitingCode.current) return;
    router.push(`/join/${waitingCode.current}`);
    waitingCode.current = null;
  }, [ready]);

  usePush(ready);

  if (loading) return null;
  if (session && !profile && profileState === 'failed') {
    return (
      <View style={styles.failed}>
        <ErrorView message="Couldn't reach Basement Poker. Check your connection." onRetry={() => void refreshProfile()} />
        <Button title="Sign out" variant="secondary" onPress={() => void signOut()} />
      </View>
    );
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.text,
      }}
    >
      {/* Stays up for the moment it takes to load the profile after signing in. */}
      <Stack.Protected guard={!session || (!profile && profileState !== 'loaded')}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
      <Stack.Protected guard={!!session && !profile && profileState === 'loaded'}>
        <Stack.Screen name="choose-username" />
      </Stack.Protected>
      <Stack.Protected guard={!!session && !!profile}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="join/[code]" />
        <Stack.Screen name="group/[id]/history" options={{ headerShown: true, title: 'History' }} />
        <Stack.Screen name="group/[id]/debts" options={{ headerShown: true, title: 'Debts and credit' }} />
        <Stack.Screen name="group/[id]/debt" options={{ headerShown: true, title: '' }} />
        <Stack.Screen name="group/new" options={{ headerShown: true, title: 'Add a group', presentation: 'modal' }} />
        <Stack.Screen name="group/[id]/index" options={{ headerShown: true, title: '' }} />
        <Stack.Screen name="group/[id]/manage" options={{ headerShown: true, title: 'Manage' }} />
        <Stack.Screen name="group/[id]/seasons" options={{ headerShown: true, title: 'Seasons' }} />
        <Stack.Screen name="group/[id]/privacy" options={{ headerShown: true, title: 'Privacy' }} />
        <Stack.Screen name="group/[id]/nights" options={{ headerShown: true, title: 'Game nights' }} />
        <Stack.Screen name="night/[id]/index" options={{ headerShown: true, title: 'Game night' }} />
        <Stack.Screen name="night/[id]/edit" options={{ headerShown: true, title: 'Change this game', presentation: 'modal' }} />
        <Stack.Screen name="group/[id]/presets" options={{ headerShown: true, title: 'Presets and chips' }} />
        <Stack.Screen name="group/[id]/settings" options={{ headerShown: true, title: 'Group settings' }} />
        <Stack.Screen name="group/[id]/members" options={{ headerShown: true, title: 'Members' }} />
        <Stack.Screen name="group/[id]/invite" options={{ headerShown: true, title: 'Invite people' }} />
        <Stack.Screen name="group/[id]/preset" options={{ headerShown: true, title: 'New preset', presentation: 'modal' }} />
        <Stack.Screen name="group/[id]/stack" options={{ headerShown: true, title: 'New stack', presentation: 'modal' }} />
        <Stack.Screen name="group/[id]/log/[kind]" options={{ headerShown: true, title: '', presentation: 'modal' }} />
        <Stack.Screen name="group/[id]/start" options={{ presentation: 'modal' }} />
        <Stack.Screen name="group/[id]/new-session" options={{ headerShown: true, title: 'Start a session', presentation: 'modal' }} />
        <Stack.Screen name="session/[id]/index" options={{ headerShown: true, title: 'Session' }} />
        <Stack.Screen name="session/[id]/wrap-up" options={{ headerShown: true, title: 'Your night', presentation: 'modal' }} />
        <Stack.Screen name="session/[id]/end" options={{ headerShown: true, title: 'End session', presentation: 'modal' }} />
        <Stack.Screen name="user/[id]" options={{ headerShown: true, title: '' }} />
        <Stack.Screen name="rival/[id]" options={{ headerShown: true, title: 'Rivalry' }} />
        <Stack.Screen name="settings" options={{ headerShown: true, title: 'Settings' }} />
        <Stack.Screen name="blocked" options={{ headerShown: true, title: 'Blocked people' }} />
        <Stack.Screen name="log/[id]" options={{ headerShown: true, title: 'Log' }} />
        <Stack.Screen name="find" options={{ headerShown: true, title: 'Find', presentation: 'modal' }} />
        <Stack.Screen name="requests" options={{ headerShown: true, title: 'Requests' }} />
        <Stack.Screen name="presets" options={{ headerShown: true, title: 'Game Presets' }} />
        <Stack.Screen name="chip-tool" options={{ headerShown: true, title: 'Chip Denominations' }} />
        <Stack.Screen name="account" options={{ headerShown: true, title: 'Edit profile' }} />
        <Stack.Screen name="ways-to-pay" options={{ headerShown: true, title: 'Ways to pay you' }} />
        <Stack.Screen name="guest/[id]" options={{ headerShown: true, title: 'Guest' }} />
        <Stack.Screen
          name="comments"
          // The screen draws its own sheet over a dimmed feed: a native form sheet's layout
          // and keyboard handling put the text box under the keyboard.
          options={{ presentation: 'transparentModal', animation: 'slide_from_bottom', contentStyle: { backgroundColor: 'transparent' } }}
        />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="light" />
      <RootNavigator />
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  failed: { flex: 1, padding: 24, paddingBottom: 48, backgroundColor: colors.background },
});
