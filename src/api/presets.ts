import { supabase } from '../lib/supabase';
import type { Json } from './database.types';
import { addKnownErrors, toApiError, unwrap } from './rpc';
import type { GamePreset, MoneyMode } from './types';

addKnownErrors(['invalid_settings', 'invalid_preset_name', 'invalid_money_mode', 'not_friends']);

async function myUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw toApiError(error ?? { message: 'not_signed_in' });
  return data.user.id;
}

/** A preset in your list, with who first made it when that wasn't you. */
export interface MyPreset extends GamePreset {
  /** The creator's display name, for a preset you added from a friend. Null for your own. */
  createdByName: string | null;
}

type CreatorJoin = { display_name: string } | null;

/** Your saved game setups (for example "10/20 cent NLH"), in name order. They work in every group. */
export async function listMyPresets(): Promise<MyPreset[]> {
  const me = await myUserId();
  const rows = unwrap(
    await supabase
      .from('game_presets')
      .select('*, creator:profiles!game_presets_created_by_fkey(display_name)')
      .eq('owner_id', me)
      .order('name'),
  );
  return rows.map(({ creator, ...p }) => ({
    ...p,
    createdByName: p.created_by && p.created_by !== me ? ((creator as CreatorJoin)?.display_name ?? null) : null,
  }));
}

export async function createPreset(name: string, settings: Json, gameKind = 'poker_cash', moneyMode: MoneyMode = 'bank'): Promise<GamePreset> {
  return unwrap(
    await supabase.rpc('create_preset', {
      p_name: name,
      p_game_kind: gameKind,
      p_settings: settings,
      p_money_mode: moneyMode,
    }),
  );
}

/** Edits a preset. Leaving moneyMode out keeps the preset's. */
export async function updatePreset(presetId: string, name: string, settings: Json, moneyMode?: MoneyMode): Promise<GamePreset> {
  return unwrap(
    await supabase.rpc('update_preset', {
      p_preset: presetId,
      p_name: name,
      p_settings: settings,
      ...(moneyMode ? { p_money_mode: moneyMode } : {}),
    }),
  );
}

export async function deletePreset(presetId: string): Promise<void> {
  unwrap(await supabase.rpc('delete_preset', { p_preset: presetId }));
}

/** Sends one of your presets to friends. Returns how many got it (a friend who already has it waiting isn't counted). */
export async function sharePreset(presetId: string, friendIds: string[]): Promise<number> {
  return unwrap(await supabase.rpc('share_preset', { p_preset: presetId, p_friends: friendIds }));
}

/** A preset a friend sent you, waiting for you to add or dismiss it. */
export interface PresetShare {
  id: string;
  preset: GamePreset;
  /** Who sent it. */
  fromName: string;
  /** Who first made it (shown as "Created by ..."). */
  createdByName: string | null;
}

type ShareRow = {
  id: string;
  from: { display_name: string } | null;
  preset: (GamePreset & { creator: CreatorJoin }) | null;
};

export async function listPresetShares(): Promise<PresetShare[]> {
  const me = await myUserId();
  const rows = unwrap(
    await supabase
      .from('preset_shares')
      .select(
        'id, from:profiles!preset_shares_from_id_fkey(display_name), preset:game_presets(*, creator:profiles!game_presets_created_by_fkey(display_name))',
      )
      .eq('to_id', me)
      .order('created_at', { ascending: false }),
  ) as unknown as ShareRow[];
  return rows.flatMap((r) => {
    if (!r.preset) return [];
    const { creator, ...preset } = r.preset;
    const fromName = r.from?.display_name ?? 'A friend';
    const creatorName = creator?.display_name ?? null;
    return [{ id: r.id, preset, fromName, createdByName: creatorName ?? fromName }];
  });
}

/** Adds a shared preset to your list, as your own copy. */
export async function addSharedPreset(shareId: string): Promise<GamePreset> {
  return unwrap(await supabase.rpc('add_shared_preset', { p_share: shareId }));
}

export async function dismissPresetShare(shareId: string): Promise<void> {
  unwrap(await supabase.rpc('dismiss_preset_share', { p_share: shareId }));
}

/** A preset in a group's list (its Presets tab), with who added it. */
export interface GroupPreset extends GamePreset {
  /** Who added it to the group, or null if they've deleted their account. */
  addedByName: string | null;
}

/** A group's presets, in name order. Anyone in the group can start a session with them. */
export async function listGroupPresets(groupId: string): Promise<GroupPreset[]> {
  const rows = unwrap(
    await supabase
      .from('game_presets')
      .select('*, creator:profiles!game_presets_created_by_fkey(display_name)')
      .eq('group_id', groupId)
      .order('name'),
  );
  return rows.map(({ creator, ...p }) => ({ ...p, addedByName: (creator as CreatorJoin)?.display_name ?? null }));
}

/** Adds a new preset to a group's list. Edit and delete it with updatePreset and deletePreset. */
export async function createGroupPreset(
  groupId: string,
  name: string,
  settings: Json,
  gameKind = 'poker_cash',
  moneyMode: MoneyMode = 'bank',
): Promise<GamePreset> {
  return unwrap(
    await supabase.rpc('create_group_preset', {
      p_group: groupId,
      p_name: name,
      p_game_kind: gameKind,
      p_settings: settings,
      p_money_mode: moneyMode,
    }),
  );
}

/** Copies one of your presets into a group, or (no groupId) a group's preset into your own list. */
export async function copyPreset(presetId: string, groupId?: string): Promise<GamePreset> {
  return unwrap(await supabase.rpc('copy_preset', { p_preset: presetId, ...(groupId ? { p_group: groupId } : {}) }));
}
