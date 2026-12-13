import { render, screen } from '@testing-library/react-native';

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
