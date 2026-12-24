/**
 * Username rules (the database checks the same rules when a username is claimed):
 * 3 to 20 characters, only a-z, 0-9 and _, starting with a letter. Stored in lower case.
 */

export type UsernameError = 'length' | 'chars' | 'start' | 'blocked';
export type UsernameResult = { ok: true; username: string } | { ok: false; error: UsernameError };

// Names that could be mistaken for the app or its staff.
// The database blocks the same names, except the two basementpoker ones, which only the app blocks so far.
const RESERVED = new Set([
  'admin',
  'administrator',
  'support',
  'help',
  'staff',
  'moderator',
  'mod',
  'official',
  'basementbankrolls',
  'basement_bankrolls',
  'basementpoker',
  'basement_poker',
  'system',
  'root',
  'null',
  'undefined',
  'unknown_player',
  'deleted_player',
]);

export function validateUsername(raw: string): UsernameResult {
  const username = raw.trim().toLowerCase();
  const length = [...username].length;
  if (length < 3 || length > 20) return { ok: false, error: 'length' };
  if (!/^[a-z0-9_]+$/.test(username)) return { ok: false, error: 'chars' };
  if (!/^[a-z]/.test(username)) return { ok: false, error: 'start' };
  if (RESERVED.has(username)) return { ok: false, error: 'blocked' };
  return { ok: true, username };
}
