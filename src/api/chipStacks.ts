import { byValue, type PokerChip } from '../games/poker_cash/chips';
import { supabase } from '../lib/supabase';
import type { Json } from './database.types';
import { addKnownErrors, toApiError, unwrap } from './rpc';

addKnownErrors(['invalid_chips', 'invalid_stack_name', 'not_friends']);

async function myUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw toApiError(error ?? { message: 'not_signed_in' });
  return data.user.id;
}

/** A saved chip stack: what each colour is worth and how many a buy-in gets. */
export interface ChipStack {
  id: string;
  name: string;
  chips: PokerChip[];
  /** Who made it, for a stack you added from a friend ("Created by Alice"). Null for your own and the app's. */
  createdByName: string | null;
}

type CreatorJoin = { display_name: string } | null;
type Row = { id: string; name: string; chips: Json; created_by: string | null; creator?: CreatorJoin };
const chipsOf = (chips: Json) => (Array.isArray(chips) ? byValue(chips as unknown as PokerChip[]) : []);
const fromRow = (r: Row, me?: string): ChipStack => ({
  id: r.id,
  name: r.name,
  chips: chipsOf(r.chips),
  createdByName: r.created_by && r.created_by !== me ? (r.creator?.display_name ?? null) : null,
});

const SELECT = 'id, name, chips, created_by, creator:profiles!chip_stacks_created_by_fkey(display_name)';

/** Your saved chip stacks, in name order. Everyone starts with the app's "$20 buy-in". */
export async function listChipStacks(): Promise<ChipStack[]> {
  const me = await myUserId();
  const rows = unwrap(await supabase.from('chip_stacks').select(SELECT).eq('owner_id', me).order('name')) as unknown as Row[];
  return rows.map((r) => fromRow(r, me));
}

/** Saves a new stack (id null) or changes one of yours. */
export async function saveChipStack(id: string | null, name: string, chips: PokerChip[]): Promise<ChipStack> {
  const r = unwrap(await supabase.rpc('save_chip_stack', { p_stack: id, p_name: name, p_chips: chips as unknown as Json }));
  return { id: r.id, name: r.name, chips: chipsOf(r.chips), createdByName: null };
}

export async function deleteChipStack(id: string): Promise<void> {
  unwrap(await supabase.rpc('delete_chip_stack', { p_stack: id }));
}

/** Sends one of your stacks to friends. Returns how many got it. */
export async function shareChipStack(stackId: string, friendIds: string[]): Promise<number> {
  return unwrap(await supabase.rpc('share_chip_stack', { p_stack: stackId, p_friends: friendIds }));
}

/** A chip stack a friend sent you, waiting for you to add or dismiss it. */
export interface ChipStackShare {
  id: string;
  stack: ChipStack;
  /** Who sent it. */
  fromName: string;
}

type ShareRow = { id: string; from: { display_name: string } | null; stack: Row | null };

export async function listChipStackShares(): Promise<ChipStackShare[]> {
  const me = await myUserId();
  const rows = unwrap(
    await supabase
      .from('chip_stack_shares')
      .select(`id, from:profiles!chip_stack_shares_from_id_fkey(display_name), stack:chip_stacks(${SELECT})`)
      .eq('to_id', me)
      .order('created_at', { ascending: false }),
  ) as unknown as ShareRow[];
  return rows.flatMap((r) => {
    if (!r.stack) return [];
    const fromName = r.from?.display_name ?? 'A friend';
    const stack = fromRow(r.stack, me);
    // A starter stack someone passes on counts as theirs, as it will once added.
    return [{ id: r.id, fromName, stack: { ...stack, createdByName: stack.createdByName ?? fromName } }];
  });
}

/** Adds a shared stack to your list, as your own copy. */
export async function addSharedChipStack(shareId: string): Promise<void> {
  unwrap(await supabase.rpc('add_shared_chip_stack', { p_share: shareId }));
}

export async function dismissChipStackShare(shareId: string): Promise<void> {
  unwrap(await supabase.rpc('dismiss_chip_stack_share', { p_share: shareId }));
}
