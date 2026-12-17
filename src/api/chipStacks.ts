import type { PokerChip } from '../games/poker_cash/chips';
import { supabase } from '../lib/supabase';
import type { Json } from './database.types';
import { addKnownErrors, unwrap } from './rpc';

addKnownErrors(['invalid_chips', 'invalid_stack_name']);

/** A saved chip stack: what each colour is worth and how many a buy-in gets. */
export interface ChipStack {
  id: string;
  name: string;
  chips: PokerChip[];
}

type Row = { id: string; name: string; chips: Json };
const fromRow = (r: Row): ChipStack => ({ id: r.id, name: r.name, chips: Array.isArray(r.chips) ? (r.chips as unknown as PokerChip[]) : [] });

/** Your saved chip stacks, in name order. Everyone starts with the app's "$20 buy-in". */
export async function listChipStacks(): Promise<ChipStack[]> {
  return unwrap(await supabase.from('chip_stacks').select('id, name, chips').order('name')).map(fromRow);
}

/** Saves a new stack (id null) or changes one of yours. */
export async function saveChipStack(id: string | null, name: string, chips: PokerChip[]): Promise<ChipStack> {
  return fromRow(unwrap(await supabase.rpc('save_chip_stack', { p_stack: id, p_name: name, p_chips: chips as unknown as Json })));
}

export async function deleteChipStack(id: string): Promise<void> {
  unwrap(await supabase.rpc('delete_chip_stack', { p_stack: id }));
}
