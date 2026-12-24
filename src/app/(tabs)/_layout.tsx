import { router, Tabs } from 'expo-router';

import { addGroup } from '../../features/home/HomeScreen';
import { TopBar, type TopBarAction } from '../../features/menu/TopBar';
import { colors } from '../../ui/theme';

/** The gold + in the top bar, for the tabs that have a main action. */
const ACTIONS: Record<string, TopBarAction> = {
  logs: { label: 'New entry', onPress: () => router.push('/log/new') },
  index: { label: 'Add a group', onPress: addGroup },
  players: { label: 'Find people', onPress: () => router.push('/find-people') },
};

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        // Every tab shares the top bar: your picture (opens the side menu), the tab's name and its +.
        header: ({ options, route }) => <TopBar title={typeof options.title === 'string' ? options.title : ''} action={ACTIONS[route.name]} />,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Groups' }} />
      <Tabs.Screen name="feed" options={{ title: 'Feed' }} />
      <Tabs.Screen name="stats" options={{ title: 'Stats' }} />
      <Tabs.Screen name="logs" options={{ title: 'Logs' }} />
      <Tabs.Screen name="players" options={{ title: 'Players' }} />
    </Tabs>
  );
}
