import { Stack } from 'expo-router';

import { colors } from '../../../../ui/theme';

/** New game: start one now or schedule it for later. Now picks the game, then sets it up, in one sheet with a back button between them. */
export default function StartLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: true,
        contentStyle: { backgroundColor: colors.background },
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.text,
      }}
    >
      <Stack.Screen name="index" options={{ title: 'New game' }} />
      <Stack.Screen name="session" options={{ title: 'Start a session', headerBackTitle: 'Games' }} />
      <Stack.Screen name="log/[kind]" options={{ title: '', headerBackTitle: 'Games' }} />
    </Stack>
  );
}
