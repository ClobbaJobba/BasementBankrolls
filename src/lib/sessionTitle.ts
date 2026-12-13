/**
 * A session's name. Sessions the host hasn't named are called after their preset (or the
 * group) plus the date, in the viewer's own time zone: "Friday 10/20 · Dec 13".
 */
export function sessionTitle(
  session: { name: string | null; started_at: string },
  fallbackName: string,
  timeZone?: string,
): string {
  if (session.name) return session.name;
  const date = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone }).format(new Date(session.started_at));
  return `${fallbackName} · ${date}`;
}
