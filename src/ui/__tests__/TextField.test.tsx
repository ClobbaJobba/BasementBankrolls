import { fireEvent, render, screen } from '@testing-library/react-native';

import { useState } from 'react';
import { Text } from 'react-native';

import { needsDoneBar, TextField } from '../TextField';

test('number pads and multi-line boxes get a Done bar; normal text boxes do not', () => {
  expect(needsDoneBar({ keyboardType: 'decimal-pad' })).toBe(true);
  expect(needsDoneBar({ keyboardType: 'number-pad' })).toBe(true);
  expect(needsDoneBar({ multiline: true })).toBe(true);
  expect(needsDoneBar({})).toBe(false);
  expect(needsDoneBar({ keyboardType: 'email-address' })).toBe(false);
});

test('a money field shows a Done button to close the keyboard', async () => {
  await render(<TextField label="Usual buy-in" keyboardType="decimal-pad" />);
  expect(screen.getByRole('button', { name: 'Done' })).toBeTruthy();
});

test('a name field has no Done bar (return closes it)', async () => {
  await render(<TextField label="Name" />);
  expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();
});

function Harness() {
  const [amount, setAmount] = useState('');
  return (
    <>
      <TextField label="Amount" value={amount} onChangeText={setAmount} />
      <Text>{`Amount is ${amount}`}</Text>
      <Text accessibilityRole="button" onPress={() => setAmount('25')}>
        Use 25
      </Text>
    </>
  );
}

test('typing is left to the box, but a value the screen sets itself is shown', async () => {
  await render(<Harness />);
  // The box isn't re-set from the screen's value on every keystroke (that race lost digits).
  expect(screen.getByLabelText('Amount').props.value).toBeUndefined();
  await fireEvent.changeText(screen.getByLabelText('Amount'), '1');
  await fireEvent.changeText(screen.getByLabelText('Amount'), '10');
  expect(screen.getByText('Amount is 10')).toBeTruthy();
  expect(screen.getByLabelText('Amount').props.defaultValue).toBe(''); // not rebuilt while typing
  // A value the screen sets itself (filling or clearing the field) does reach the box.
  await fireEvent.press(screen.getByRole('button', { name: 'Use 25' }));
  expect(screen.getByLabelText('Amount').props.defaultValue).toBe('25');
});

test('a multi-line box leaves swipes to the screen, which closes the keyboard', async () => {
  await render(<TextField label="House rules" multiline />);
  expect(screen.getByLabelText('House rules').props.scrollEnabled).toBe(false);
});
