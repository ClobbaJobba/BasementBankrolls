import { render, screen } from '@testing-library/react-native';
import { HeaderShownContext } from 'expo-router/react-navigation';
import { Text } from 'react-native';

import { Screen } from '../Screen';

jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: (props: { edges?: string[]; children: unknown }) => <View testID="safe" {...props} /> };
});

test('under a header (the top bar) the screen leaves the top to the header', async () => {
  await render(
    <HeaderShownContext.Provider value>
      <Screen>
        <Text>hi</Text>
      </Screen>
    </HeaderShownContext.Provider>,
  );
  expect(screen.getByTestId('safe').props.edges).toEqual(['left', 'right', 'bottom']);
});

test('with no header the screen keeps clear of the status bar itself', async () => {
  await render(
    <Screen>
      <Text>hi</Text>
    </Screen>,
  );
  expect(screen.getByTestId('safe').props.edges).toBeUndefined();
});

test('swiping a scrolling screen closes the keyboard', async () => {
  await render(
    <Screen scroll>
      <Text testID="inside">hi</Text>
    </Screen>,
  );
  let node = screen.getByTestId('inside').parent;
  while (node && node.props.keyboardDismissMode === undefined) node = node.parent;
  expect(node?.props.keyboardDismissMode).toBe('on-drag');
});
