import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { Chips } from '../Chips';

const options = ['7d', 'custom'] as const;
const format = (o: string) => (o === 'custom' ? 'Custom' : '7D');

test('byText keeps every chip the same text size: a longer chip gets more room instead of smaller text', async () => {
  await render(<Chips label="Time frame" options={options} value="7d" onChange={() => undefined} format={format} fill byText />);
  for (const text of ['7D', 'Custom']) {
    expect(screen.getByText(text).props.adjustsFontSizeToFit).toBe(false);
  }
  const chip = StyleSheet.flatten(screen.getByRole('radio', { name: 'Custom' }).props.style);
  expect(chip.flexGrow).toBe(1);
  expect(chip.flexBasis).toBe('auto');
});

test('plain fill still shares the row equally and shrinks long text to fit', async () => {
  await render(<Chips label="Time frame" options={options} value="7d" onChange={() => undefined} format={format} fill />);
  expect(screen.getByText('Custom').props.adjustsFontSizeToFit).toBe(true);
  expect(StyleSheet.flatten(screen.getByRole('radio', { name: 'Custom' }).props.style).flex).toBe(1);
});
