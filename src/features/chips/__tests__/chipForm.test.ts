import { chipRowsFrom, chipsFromRows, freeChipColors, sortChipRows, standardStackFromRows } from '../chipForm';

const rows = [
  { color: 'white', value: '0.25', standard: '8' },
  { color: 'red', value: '1', standard: '4' },
  { color: 'black', value: '5', standard: '' },
];

test('chip rows become chips in order of value', () => {
  expect(chipsFromRows([rows[1], rows[0], rows[2]])).toEqual({
    ok: true,
    chips: [
      { color: 'white', valueCents: 25, standardCount: 8 },
      { color: 'red', valueCents: 100, standardCount: 4 },
      { color: 'black', valueCents: 500 },
    ],
  });
});

test('chip problems point at the chip', () => {
  expect(chipsFromRows([rows[0], { color: 'red', value: '0', standard: '' }])).toEqual({ ok: false, error: 'chip_value', index: 1 });
  expect(chipsFromRows([{ color: 'red', value: '1', standard: '2.5' }])).toEqual({ ok: false, error: 'chip_count', index: 0 });
});

test('saved chips come back as rows in order of value, and only unused colours are offered', () => {
  const back = chipRowsFrom({ chips: [{ color: 'blue', valueCents: 500 }, { color: 'red', valueCents: 100, standardCount: 4 }] });
  expect(back).toEqual([
    { color: 'red', value: '1.00', standard: '4' },
    { color: 'blue', value: '5.00', standard: '' },
  ]);
  expect(freeChipColors(back).map((c) => c.key)).not.toContain('red');
  expect(freeChipColors(back)).toHaveLength(8);
  expect(standardStackFromRows(back)).toBe(400);
  expect(standardStackFromRows([{ color: 'red', value: '1', standard: '' }])).toBeUndefined();
});

test('rows sort by value, with unreadable values last', () => {
  const unsorted = [
    { color: 'green', value: '25', standard: '' },
    { color: 'pink', value: '', standard: '' },
    { color: 'white', value: '0.25', standard: '' },
    { color: 'red', value: '1', standard: '' },
  ];
  expect(sortChipRows(unsorted).map((r) => r.color)).toEqual(['white', 'red', 'green', 'pink']);
});
