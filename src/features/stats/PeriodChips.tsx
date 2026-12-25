import { useState } from 'react';

import type { Season, TimeSpan } from '../../api/groupPage';
import { Chips } from '../../ui/Chips';
import { ALL_TIME, currentSeason, daysText, seasonSpan } from '../groups/seasons';
import { ResultsFromSheet } from './ResultsFromSheet';

/** What a group's leaderboard or Nights covers: a season, a quick stretch up to now, or your own dates. */
export type BoardPeriod = { kind: 'season'; season: Season } | { kind: '30d' | '90d' | 'ytd' | 'all' } | { kind: 'custom'; from: Date; to: Date };

const QUICK = ['30d', '90d', 'ytd', 'all'] as const;
type Chip = 'pick' | (typeof QUICK)[number];
const chipName: Record<(typeof QUICK)[number], string> = { '30d': '30D', '90d': '90D', ytd: 'YTD', all: 'All' };
const chipSays: Record<(typeof QUICK)[number], string> = { '30d': 'Last 30 days', '90d': 'Last 90 days', ytd: 'This year', all: 'All time' };

/** The stretch of time a period covers. A custom range includes all of its last day. */
export function periodSpan(p: BoardPeriod, now: Date): TimeSpan {
  switch (p.kind) {
    case 'season':
      return seasonSpan(p.season);
    case 'all':
      return ALL_TIME;
    case 'custom':
      return {
        from: new Date(p.from.getFullYear(), p.from.getMonth(), p.from.getDate()).toISOString(),
        to: new Date(p.to.getFullYear(), p.to.getMonth(), p.to.getDate() + 1).toISOString(),
      };
    case 'ytd':
      return { from: new Date(now.getFullYear(), 0, 1).toISOString(), to: null };
    default:
      return { from: new Date(now.getFullYear(), now.getMonth(), now.getDate() - (p.kind === '30d' ? 30 : 90)).toISOString(), to: null };
  }
}

/**
 * The time period row on a group's Leaderboard and Nights. The first chip is a season (the one
 * on now, until you pick another) and opens a sheet with every season, all time and your own
 * dates; beside it, 30D, 90D, YTD and All.
 */
export function PeriodChips({
  groupId,
  seasons,
  period,
  now,
  onChange,
}: {
  groupId: string;
  seasons: Season[];
  period: BoardPeriod;
  now: Date;
  onChange(period: BoardPeriod): void;
}) {
  const [picking, setPicking] = useState(false);
  const first = currentSeason(seasons, now) ?? seasons[0];
  const pickName = period.kind === 'season' ? period.season.name : period.kind === 'custom' ? daysText(period.from, period.to, now) : (first?.name ?? 'Dates');
  const chip: Chip = period.kind === 'season' || period.kind === 'custom' ? 'pick' : period.kind;

  return (
    <>
      <Chips<Chip>
        label="Time period"
        hideLabel
        options={['pick', ...QUICK]}
        value={chip}
        onChange={(c) => (c === 'pick' ? setPicking(true) : onChange({ kind: c }))}
        format={(c) => (c === 'pick' ? `${pickName} ▾` : chipName[c])}
        describe={(c) => (c === 'pick' ? `${pickName}, choose a season or dates` : chipSays[c])}
        fill
        byText
      />
      {picking ? (
        <ResultsFromSheet
          groupId={groupId}
          seasons={seasons}
          period={period}
          now={now}
          onPick={(p) => {
            onChange(p);
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </>
  );
}
