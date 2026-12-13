import { supabase } from '../lib/supabase';
import { addKnownErrors, unwrap } from './rpc';

addKnownErrors(['name_required', 'invalid_times', 'invalid_amount', 'text_too_long']);

/** A personal log: a cash game you played outside the app's groups, entered by hand. */
export interface PersonalLogInput {
  name: string;
  /** Without times, startedAt and endedAt are the same moment (midday on the day played). */
  startedAt: string;
  endedAt: string;
  buyInCents: number;
  cashOutCents: number;
  note: string;
  /** Hidden from followers (friends still see it), like a group session hidden from your profile. */
  hidden: boolean;
}

/** Creates a log (id null) or updates one of yours. Returns its id. */
export async function savePersonalLog(id: string | null, log: PersonalLogInput): Promise<string> {
  return unwrap(
    await supabase.rpc('save_personal_log', {
      // The database treats a missing id as "new"; the generated types don't know it can be null.
      p_session: id as string,
      p_name: log.name,
      p_started_at: log.startedAt,
      p_ended_at: log.endedAt,
      p_buy_in_cents: log.buyInCents,
      p_cash_out_cents: log.cashOutCents,
      p_note: log.note,
      p_hidden: log.hidden,
    }),
  );
}
