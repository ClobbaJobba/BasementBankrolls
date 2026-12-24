import { router, Tabs } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { Text, type ColorValue } from 'react-native';

import { addGroup } from '../../features/home/HomeScreen';
import { TopBar, type TopBarAction } from '../../features/menu/TopBar';
import { colors } from '../../ui/theme';

/** The gold + in the top bar, for the tabs that have a main action. */
const ACTIONS: Record<string, TopBarAction> = {
  index: { label: 'Add a group', onPress: addGroup, search: () => router.push('/find') },
  players: { label: 'Find people', onPress: () => router.push('/find?tab=people') },
  you: { label: 'Add an outside game', onPress: () => router.push('/log/new') },
};

function icon(name: SFSymbol, fallback: string) {
  return function TabIcon({ color }: { color: ColorValue }) {
    return <SymbolView name={name} size={24} tintColor={color} fallback={<Text style={{ color, fontSize: 20 }}>{fallback}</Text>} />;
  };
}

/**
 * The four tabs, the same for everyone. Hosting isn't a tab: host tools show up inside the
 * groups and games you run (Needs you on Games, Manage on a group, Host in a live session).
 */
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
      <Tabs.Screen name="index" options={{ title: 'Games', tabBarIcon: icon('suit.spade.fill', '♠') }} />
      <Tabs.Screen name="feed" options={{ title: 'Feed', tabBarIcon: icon('rectangle.stack.fill', '▤') }} />
      <Tabs.Screen name="players" options={{ title: 'Players', tabBarIcon: icon('person.2.fill', '☺') }} />
      <Tabs.Screen name="you" options={{ title: 'You', tabBarIcon: icon('chart.line.uptrend.xyaxis', '↗') }} />
    </Tabs>
  );
}
