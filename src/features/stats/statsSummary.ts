import type { MyResultRow } from '../../api/stats';

/** Everything the Stats tab and Account totals show, for one currency. */
export interface StatsSummary {
  currency: string;
  /** Net up or down, in cents. */
  netCents: number;
  /** What you put in, in total (buy-ins, flip prices). */
  stakeCents: number;
  sessions: number;
  /** Average put in per session. */
  averageStakeCents: number;
  /** Net per hour over sessions with real start and end times; null when there are none. */
  hourlyCents: number | null;
  /** Share of sessions you finished up, 0 to 1. */
  winRate: number;
  /** Your best and worst single sessions (null when there's no win, or no loss). */
  biggestWinCents: number | null;
  biggestLossCents: number | null;
  /** The most sessions in a row you finished up. */
  longestWinStreak: number;
  /** The most sessions in a row you finished down. Breaking even ends either streak. */
  longestLossStreak: number;
  /** Of the sessions where you rebought at least once, the share you still finished up; null when you never rebought. */
  comebackRate: number | null;
  /** How many sessions you rebought in, and how many of those you finished up. */
  rebuySessions: number;
  comebacks: number;
  /** The most rebuys in one session. */
  mostRebuys: number;
  /** Your running total after each session, oldest first (the Overview sparkline). */
  runningCents: number[];
}

interface SessionTotal {
  started: number;
  ended: number;
  result: number;
  stake: number;
  rebuys: number;
}

/**
 * Adds up your results, one summary per currency (dollars and euros are never mixed). A
 * session with several game types counts once, with its games added together. Rows should
 * already be filtered (time frame, game types, logs).
 */
export function summarize(
  rows: Pick<MyResultRow, 'currency' | 'session_id' | 'started_at' | 'ended_at' | 'result_cents' | 'stake_cents' | 'rebuys'>[],
): StatsSummary[] {
  const byCurrency = new Map<string, Map<string, SessionTotal>>();
  for (const r of rows) {
    const sessions = byCurrency.get(r.currency) ?? new Map<string, SessionTotal>();
    byCurrency.set(r.currency, sessions);
    const s = sessions.get(r.session_id) ?? {
      started: new Date(r.started_at).getTime(),
      ended: new Date(r.ended_at).getTime(),
      result: 0,
      stake: 0,
      rebuys: 0,
    };
    s.result += r.result_cents;
    s.stake += r.stake_cents;
    s.rebuys += r.rebuys ?? 0;
    sessions.set(r.session_id, s);
  }
  return [...byCurrency.entries()]
    .map(([currency, map]) => {
      const list = [...map.values()].sort((a, b) => a.ended - b.ended);
      const net = list.reduce((t, s) => t + s.result, 0);
      const stake = list.reduce((t, s) => t + s.stake, 0);
      const timed = list.filter((s) => s.ended - s.started >= 60_000);
      const hours = timed.reduce((t, s) => t + (s.ended - s.started) / 3_600_000, 0);
      const wins = list.filter((s) => s.result > 0).map((s) => s.result);
      const losses = list.filter((s) => s.result < 0).map((s) => s.result);
      let streak = 0;
      let longest = 0;
      let lossStreak = 0;
      let longestLoss = 0;
      for (const s of list) {
        streak = s.result > 0 ? streak + 1 : 0;
        longest = Math.max(longest, streak);
        lossStreak = s.result < 0 ? lossStreak + 1 : 0;
        longestLoss = Math.max(longestLoss, lossStreak);
      }
      const rebought = list.filter((s) => s.rebuys > 0);
      const comebacks = rebought.filter((s) => s.result > 0).length;
      return {
        currency,
        netCents: net,
        stakeCents: stake,
        sessions: list.length,
        averageStakeCents: list.length ? Math.round(stake / list.length) : 0,
        hourlyCents: hours > 0 ? Math.round(timed.reduce((t, s) => t + s.result, 0) / hours) : null,
        winRate: list.length ? wins.length / list.length : 0,
        biggestWinCents: wins.length ? Math.max(...wins) : null,
        biggestLossCents: losses.length ? Math.min(...losses) : null,
        longestWinStreak: longest,
        longestLossStreak: longestLoss,
        comebackRate: rebought.length ? comebacks / rebought.length : null,
        rebuySessions: rebought.length,
        comebacks,
        mostRebuys: list.reduce((m, s) => Math.max(m, s.rebuys), 0),
        runningCents: list.reduce<number[]>((out, s) => [...out, (out[out.length - 1] ?? 0) + s.result], []),
      };
    })
    .sort((a, b) => b.sessions - a.sessions);
}
