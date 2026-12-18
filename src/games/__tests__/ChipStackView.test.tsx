import { render, screen } from '@testing-library/react-native';

import { ChipStackView, chipFace } from '../poker_cash/ChipStackView';

test('chipFace fits a value on a chip', () => {
  expect(chipFace(10)).toBe('.10');
  expect(chipFace(25)).toBe('.25');
  expect(chipFace(150)).toBe('1.50');
  expect(chipFace(500)).toBe('5');
  expect(chipFace(2500)).toBe('25');
  expect(chipFace(100_000)).toBe('1K');
});

test('shows each chip smallest first, with the standard count', async () => {
  await render(
    <ChipStackView
      chips={[
        { color: 'black', valueCents: 500, standardCount: 1 },
        { color: 'white', valueCents: 10, standardCount: 50 },
        { color: 'red', valueCents: 25 },
      ]}
    />,
  );
  expect(screen.getByLabelText('Chips: 50 white at 0.10, red at 0.25, 1 black at 5.00')).toBeTruthy();
  expect(screen.getByText('×50')).toBeTruthy();
  expect(screen.getByText('×1')).toBeTruthy();
  expect(screen.queryAllByText(/^×/)).toHaveLength(2);
});
