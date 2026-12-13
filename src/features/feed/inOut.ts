import { getGame } from '../../games/registry';

/**
 * Each game's short line for one player on a post or profile, e.g. "In $20.00 · out $35.00"
 * for poker or "$20.00 flip · 4 players". The words come from each game's plug-in.
 */
export function inOutText(details: Record<string, Record<string, number | null>>, currency: string): string | null {
  const lines = Object.entries(details).flatMap(([kind, detail]) => {
    let line: string | null | undefined;
    try {
      line = getGame(kind).detailLine?.(detail, currency);
    } catch {
      line = null; // a game this version of the app doesn't know
    }
    return line ? [line] : [];
  });
  return lines.length > 0 ? lines.join(' · ') : null;
}
