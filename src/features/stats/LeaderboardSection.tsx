import { useState } from 'react';

import { getGroupLeaderboard } from '../../api/stats';
import { formatMoney, moneyTone } from '../../lib/money';
import { resultViews, pickResult, type ResultView } from '../../lib/results';
import { dateWindow, type DatePreset } from '../../lib/time';
import { useAsync } from '../../lib/useAsync';
import { Card, Row, SectionTitle } from '../../ui/Card';
import { Chips } from '../../ui/Chips';
import { ErrorView } from '../../ui/StateViews';
import { Body } from '../../ui/Title';
import { pivotLeaderboard, sortLeaderboard } from './leaderboard';
import { DATE_PRESETS, dateLabel, deviceTimeZone, viewLabel } from './viewLabel';

/** A group's leaderboard with a time filter and a Poker / Flips / Combined toggle. */
export function LeaderboardSection({
  groupId,
  currency,
  version,
}: {
  groupId: string;
  currency: string;
  /** Change this (e.g. the number of finished sessions) to reload. */
  version?: number;
}) {
  const [preset, setPreset] = useState<DatePreset>('month');
  const [view, setView] = useState<ResultView>('combined');
  const state = useAsync(
    async () => pivotLeaderboard(await getGroupLeaderboard(groupId, dateWindow(preset, new Date(), deviceTimeZone()))),
    [groupId, preset, version],
  );

  const entries = state.data ?? [];
  const views = resultViews(entries.map((e) => e.byGame));
  const shown = views.includes(view) ? view : 'combined';

  return (
    <>
      <SectionTitle>Leaderboard</SectionTitle>
      <Chips label="Time period" options={DATE_PRESETS} value={preset} onChange={setPreset} format={dateLabel} />
      {views.length > 2 ? <Chips label="Show" options={views} value={shown} onChange={setView} format={viewLabel} /> : null}
      {state.error ? <ErrorView onRetry={state.reload} /> : null}
      {state.data && entries.length === 0 ? <Body muted>No finished sessions in this period yet.</Body> : null}
      {entries.length > 0 ? (
        <Card>
          {sortLeaderboard(entries, shown).map((e, i) => {
            const cents = pickResult(e.byGame, shown);
            return (
            <Row
              key={e.userId ?? `deleted:${e.displayName}`}
              left={`${i + 1}. ${e.displayName}`}
              sub={`${e.sessionsPlayed} ${e.sessionsPlayed === 1 ? 'session' : 'sessions'}`}
              right={formatMoney(cents, currency, { sign: true })}
              rightTone={moneyTone(cents)}
            />
            );
          })}
        </Card>
      ) : null}
    </>
  );
}
