import { formValuesFrom, settingsFromForm } from '../presetForm';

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

test('presets are stakes only, so no chips are saved', () => {
  const r = settingsFromForm({ ...filled, defaultBuyIn: '50' });
  expect(r).toMatchObject({ ok: true, settings: { defaultBuyInCents: 5000 } });
  expect(r.ok && 'chips' in r.settings).toBe(false);
});
