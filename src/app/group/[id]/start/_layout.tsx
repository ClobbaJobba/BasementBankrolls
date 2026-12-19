import { Stack } from 'expo-router';

import { colors } from '../../../../ui/theme';

/** Start a game: pick the game, then set it up, in one sheet with a back button between them. */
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
      <Stack.Screen name="index" options={{ title: 'Start a game' }} />
      <Stack.Screen name="session" options={{ title: 'Start a session', headerBackTitle: 'Games' }} />
      <Stack.Screen name="log/[kind]" options={{ title: '', headerBackTitle: 'Games' }} />
    </Stack>
  );
}
