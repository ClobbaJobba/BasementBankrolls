import { Alert } from 'react-native';

import { promptMoney } from '../promptMoney';

type Btn = { text: string; onPress?: (t?: string) => void };

test('returns cents for a valid amount', async () => {
  jest.spyOn(Alert, 'prompt').mockImplementation((_t, _m, buttons) => {
    (buttons as Btn[])[1].onPress?.('$20.50');
  });
  await expect(promptMoney('Buy in')).resolves.toBe(2050);
});

test('returns null when cancelled', async () => {
  jest.spyOn(Alert, 'prompt').mockImplementation((_t, _m, buttons) => {
    (buttons as Btn[])[0].onPress?.();
  });
  await expect(promptMoney('Buy in')).resolves.toBeNull();
});

test('asks again with the problem explained after a bad amount', async () => {
  const answers = ['abc', '15'];
  const messages: (string | null | undefined)[] = [];
  jest.spyOn(Alert, 'prompt').mockImplementation((_t, m, buttons) => {
    messages.push(m);
    (buttons as Btn[])[1].onPress?.(answers.shift());
  });
  await expect(promptMoney('Buy in')).resolves.toBe(1500);
  expect(messages[1]).toBe("That doesn't look like an amount.");
});
