import { Tabs } from 'expo-router';

import { TopBar } from '../../features/menu/TopBar';
import { colors } from '../../ui/theme';

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        // Every tab shares the top bar: your picture (opens the side menu) and the tab's name.
        header: ({ options }) => <TopBar title={typeof options.title === 'string' ? options.title : ''} />,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen name="feed" options={{ title: 'Feed' }} />
      <Tabs.Screen name="stats" options={{ title: 'Stats' }} />
      <Tabs.Screen name="logs" options={{ title: 'Logs' }} />
      <Tabs.Screen name="index" options={{ title: 'Groups' }} />
      <Tabs.Screen name="players" options={{ title: 'Players' }} />
    </Tabs>
  );
}
