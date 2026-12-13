/**
 * A session's name. The host names it when ending it; until then (and for older sessions
 * that were never named) it goes by its preset's name, or the group's.
 */
export function sessionTitle(session: { name: string | null }, fallbackName: string): string {
  return session.name?.trim() || fallbackName;
}
