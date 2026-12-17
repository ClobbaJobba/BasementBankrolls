import { fireEvent, render, screen } from '@testing-library/react-native';

import { ChipToolScreen, formatAmount, rowCents } from '../ChipToolScreen';

test('a row is its value times its count', () => {
  expect(rowCents({ value: '0.25', count: '8' })).toBe(200);
  expect(rowCents({ value: '0.25', count: '' })).toBe(0);
  expect(rowCents({ value: 'abc', count: '3' })).toBe(0);
  expect(formatAmount(125050)).toBe('1,250.50');
});

test('counting chips adds up the stack', async () => {
  await render(<ChipToolScreen />);
  expect(screen.getByLabelText('Stack total 0.00')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('White count'), '8');
  await fireEvent.changeText(screen.getByLabelText('Red count'), '3');
  await fireEvent.changeText(screen.getByLabelText('Blue value'), '2');
  await fireEvent.changeText(screen.getByLabelText('Blue count'), '1');
  expect(screen.getByLabelText('Stack total 7.00')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Clear counts' }));
  expect(screen.getByLabelText('Stack total 0.00')).toBeTruthy();
});
