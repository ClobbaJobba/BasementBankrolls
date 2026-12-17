import { createPreset, deletePreset } from '../presets';
import { startSession } from '../sessions';
import { supabase } from '../../lib/supabase';

jest.mock('../../lib/supabase', () => ({ supabase: { rpc: jest.fn(), from: jest.fn() } }));
const rpc = supabase.rpc as jest.Mock;

beforeEach(() => rpc.mockReset());

test('createPreset sends the poker settings', async () => {
  rpc.mockResolvedValue({ data: { id: 'p1' }, error: null });
  await createPreset('g1', 'Friday', { variant: 'NLH', smallBlindCents: 10, bigBlindCents: 20 });
  expect(rpc).toHaveBeenCalledWith('create_preset', {
    p_group: 'g1',
    p_money_mode: 'bank',
    p_name: 'Friday',
    p_game_kind: 'poker_cash',
    p_settings: { variant: 'NLH', smallBlindCents: 10, bigBlindCents: 20 },
  });
});

test('bad settings become an invalid_settings error', async () => {
  rpc.mockResolvedValue({ data: null, error: { message: 'invalid_settings', code: 'P0001' } });
  await expect(deletePreset('p1')).rejects.toMatchObject({ code: 'invalid_settings' });
});

test('starting from a preset passes the preset id', async () => {
  rpc.mockResolvedValue({ data: { id: 's1' }, error: null });
  await startSession('g1', { presetId: 'p1' });
  expect(rpc).toHaveBeenCalledWith('start_session', { p_group: 'g1', p_game_kind: 'poker_cash', p_settings: {}, p_preset: 'p1' });
});

test('starting without a preset leaves p_preset out', async () => {
  rpc.mockResolvedValue({ data: { id: 's1' }, error: null });
  await startSession('g1');
  expect(rpc).toHaveBeenCalledWith('start_session', { p_group: 'g1', p_game_kind: 'poker_cash', p_settings: {} });
});
