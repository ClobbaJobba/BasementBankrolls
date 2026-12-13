import { supabase } from '../lib/supabase';
import type { Json } from './database.types';
import { addKnownErrors, unwrap } from './rpc';
import type { GamePreset } from './types';

addKnownErrors(['invalid_settings', 'invalid_preset_name']);

/** A group's saved game setups (for example "10/20 cent NLH"), in name order. */
export async function listPresets(groupId: string): Promise<GamePreset[]> {
  return unwrap(await supabase.from('game_presets').select('*').eq('group_id', groupId).order('name'));
}

export async function createPreset(groupId: string, name: string, settings: Json, gameKind = 'poker_cash'): Promise<GamePreset> {
  return unwrap(
    await supabase.rpc('create_preset', { p_group: groupId, p_name: name, p_game_kind: gameKind, p_settings: settings }),
  );
}

export async function updatePreset(presetId: string, name: string, settings: Json): Promise<GamePreset> {
  return unwrap(await supabase.rpc('update_preset', { p_preset: presetId, p_name: name, p_settings: settings }));
}

export async function deletePreset(presetId: string): Promise<void> {
  unwrap(await supabase.rpc('delete_preset', { p_preset: presetId }));
}
