import type { ChipStack } from '../../../api/chipStacks';
import type { GamePreset } from '../../../api/types';
import { defaultNightTime, nightSetups, parseSeats, setupInput } from '../setups';

jest.mock('../../../lib/supabase', () => ({ supabase: {} }));

const blinds = { variant: 'NLH', smallBlindCents: 10, bigBlindCents: 20 };
const chips = [{ color: 'white', valueCents: 10, count: 50 }];
const preset = (id: string, name: string) => ({ id, name, game_kind: 'poker_cash', settings: { ...blinds, chips }, money_mode: 'settle' }) as unknown as GamePreset;
const games = [{ key: 'poker_cash', label: 'Poker' }];

test('last time comes first, then group presets, yours, and none', () => {
  const last = { label: 'Same as last time', gameKind: 'poker_cash', settings: { ...blinds, chips }, presetId: null, moneyMode: 'bank' as const };
  const setups = nightSetups(last, [preset('g', '$20 Friday')], [preset('m', 'Deep')], games, 'USD');
  expect(setups.map((s) => s.label)).toEqual(['Same as last time', '$20 Friday', 'Deep', 'No preset']);
  expect(setups[1].hint).toBe('NLH $0.10/$0.20 · group preset');
  // Last time's chips come along; an old preset's don't.
  expect(setupInput(setups[0], undefined).settings).toEqual({ ...blinds, chips });
  expect(setupInput(setups[1], undefined)).toEqual({ gameKind: 'poker_cash', settings: blinds, presetId: 'g' });
  expect(nightSetups(null, [], [], games, 'USD').map((s) => s.label)).toEqual(['No preset']);
});

test('a picked chip stack goes on the setup', () => {
  const [setup] = nightSetups(null, [preset('g', 'x')], [], games, 'USD');
  const stack = { id: 's', name: 'Set', chips, createdByName: null } as unknown as ChipStack;
  expect(setupInput(setup, stack).settings).toMatchObject({ ...blinds, chips });
});

test('a new night defaults to the next 8 PM', () => {
  expect(defaultNightTime(new Date(2026, 11, 18, 12))).toEqual(new Date(2026, 11, 18, 20));
  expect(defaultNightTime(new Date(2026, 11, 31, 19, 30))).toEqual(new Date(2027, 0, 1, 20));
});

test('seats are 2 to 50, or blank for no limit', () => {
  expect(parseSeats(' ')).toEqual({ ok: true, seats: null });
  expect(parseSeats('6')).toEqual({ ok: true, seats: 6 });
  for (const bad of ['1', '51', '6.5', 'six']) expect(parseSeats(bad)).toEqual({ ok: false });
});
