import { chipRowsFrom, formValuesFrom, nextChipRow, settingsFromForm, standardStackFromRows } from '../presetForm';

const filled = { ...formValuesFrom('Friday', {}), smallBlind: '0.10', bigBlind: '0.20' };

test('a new form starts as NLH with empty amounts', () => {
  expect(formValuesFrom('', {})).toMatchObject({ name: '', variant: 'NLH', smallBlind: '', defaultBuyIn: '' });
});

test('saved settings come back as text in dollars', () => {
  expect(formValuesFrom('A', { variant: 'PLO', smallBlindCents: 25, bigBlindCents: 50, defaultBuyInCents: 5000 })).toMatchObject({
    variant: 'PLO',
    smallBlind: '0.25',
    bigBlind: '0.50',
    defaultBuyIn: '50.00',
  });
});

test('a filled form becomes cents, skipping empty optional boxes', () => {
  expect(settingsFromForm({ ...filled, defaultBuyIn: '$20' })).toEqual({
    ok: true,
    name: 'Friday',
    settings: { variant: 'NLH', smallBlindCents: 10, bigBlindCents: 20, defaultBuyInCents: 2000 },
  });
});

test('problems point at the box to fix', () => {
  expect(settingsFromForm({ ...filled, name: '  ' })).toMatchObject({ ok: false, error: 'name', field: 'name' });
  expect(settingsFromForm({ ...filled, bigBlind: 'abc' })).toMatchObject({ ok: false, error: 'money', field: 'bigBlind' });
  expect(settingsFromForm({ ...filled, smallBlind: '' })).toMatchObject({ ok: false, error: 'money', field: 'smallBlind' });
  expect(settingsFromForm({ ...filled, bigBlind: '0.05' })).toMatchObject({ ok: false, error: 'big_blind', field: 'bigBlind' });
  expect(settingsFromForm({ ...filled, minBuyIn: '20', maxBuyIn: '10' })).toMatchObject({ ok: false, field: 'maxBuyIn' });
});

describe('chips on the form', () => {
  const rows = [
    { color: 'white', value: '0.25', standard: '8' },
    { color: 'red', value: '1', standard: '4' },
    { color: 'black', value: '5', standard: '' },
  ];

  test('chip rows become chips, and the standard stack sets the usual buy-in', () => {
    expect(settingsFromForm({ ...filled, defaultBuyIn: '50' }, rows)).toEqual({
      ok: true,
      name: 'Friday',
      settings: {
        variant: 'NLH',
        smallBlindCents: 10,
        bigBlindCents: 20,
        defaultBuyInCents: 600,
        chips: [
          { color: 'white', valueCents: 25, standardCount: 8 },
          { color: 'red', valueCents: 100, standardCount: 4 },
          { color: 'black', valueCents: 500 },
        ],
      },
    });
  });

  test('without a standard stack the typed usual buy-in stays', () => {
    const r = settingsFromForm({ ...filled, defaultBuyIn: '50' }, [{ color: 'red', value: '1', standard: '' }]);
    expect(r).toMatchObject({ ok: true, settings: { defaultBuyInCents: 5000 } });
  });

  test('chip problems point at the chip', () => {
    expect(settingsFromForm(filled, [rows[0], { color: 'red', value: '0', standard: '' }])).toMatchObject({
      ok: false,
      error: 'chip_value',
      field: 'chip:1',
    });
    expect(settingsFromForm(filled, [{ color: 'red', value: '1', standard: '2.5' }])).toMatchObject({
      ok: false,
      error: 'chip_count',
      field: 'chip:0',
    });
  });

  test('saved chips come back as rows, and new rows take a free colour', () => {
    const back = chipRowsFrom({ chips: [{ color: 'red', valueCents: 100, standardCount: 4 }, { color: 'blue', valueCents: 500 }] });
    expect(back).toEqual([
      { color: 'red', value: '1.00', standard: '4' },
      { color: 'blue', value: '5.00', standard: '' },
    ]);
    expect(nextChipRow(back)).toEqual({ color: 'white', value: '', standard: '' });
    expect(standardStackFromRows(back)).toBe(400);
    expect(standardStackFromRows([{ color: 'red', value: '1', standard: '' }])).toBeUndefined();
  });
});
