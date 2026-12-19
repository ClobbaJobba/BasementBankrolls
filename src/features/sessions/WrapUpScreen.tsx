import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { gamesForSession, setMyLog, setMyPostTitle } from '../../api/sessions';
import type { SessionPlayer } from '../../api/types';
import type { SessionView } from '../../games/types';
import { useAuth } from '../../lib/auth';
import { formatMoney, moneyTone } from '../../lib/money';
import { sessionTitle } from '../../lib/sessionTitle';
import { formatDuration } from '../../lib/time';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Card, SectionTitle } from '../../ui/Card';
import { FormGroup } from '../../ui/FormGroup';
import { ScoreBoard, type ScoreBoardRow } from '../../ui/ScoreBoard';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { colors, space } from '../../ui/theme';
import { LogEditor, type SaveState } from './LogEditor';
import { SessionPhotos } from './SessionPhotos';
import { useLiveSession } from './useLiveSession';

/**
 * Your result and its numbers for the hero card, from each of the session's games: the
 * result from the game's `preview`, the rows from its `postStats` (poker's buy-in and
 * cash-out), the same numbers your feed post shows.
 */
export function nightSummary(
  view: Pick<SessionView, 'session' | 'players' | 'gameData'>,
  me: SessionPlayer,
  currency: string,
): { resultCents: number | null; rows: ScoreBoardRow[] } {
  let result: number | null = null;
  const rows: ScoreBoardRow[] = [];
  for (const game of gamesForSession(view.session)) {
    const mine = game.preview?.(view)[me.id];
    if (mine !== undefined && mine !== null) result = (result ?? 0) + mine;
    const detail = game.sessionDetails?.(view)[me.id];
    if (detail) {
      for (const st of game.postStats?.(detail, currency, mine ?? 0) ?? []) {
        rows.push({ label: st.label, value: st.value, tone: st.tone ?? undefined });
      }
    }
  }
  return { resultCents: result, rows };
}

/**
 * Your night (route /session/<id>/wrap-up): opens right after you cash out. A hero card with
 * your result and its numbers, then your post's headline and caption (each saves itself, with
 * one Saved for both) and your photos. Done closes it.
 */
export function WrapUpScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const live = useLiveSession(id);
  const [states, setStates] = useState<Record<string, SaveState>>({});
  // One "Saved" for both boxes.
  const trackTitle = useCallback((s: SaveState) => setStates((all) => (all.title === s ? all : { ...all, title: s })), []);
  const trackLog = useCallback((s: SaveState) => setStates((all) => (all.log === s ? all : { ...all, log: s })), []);

  if (!live.data) return live.error ? <ErrorView onRetry={live.refresh} /> : <Loading />;
  const { session, players, gameData, currency, fallbackName } = live.data;
  const me = players.find((p) => p.user_id === profile?.id) ?? null;
  const isHost = session.owner_id === profile?.id;
  const summary = me ? nightSummary({ session, players, gameData }, me, currency) : null;
  const tone = summary?.resultCents !== null && summary?.resultCents !== undefined ? moneyTone(summary.resultCents) : null;
  // Until the host approves your cash-out, it can still change.
  const waiting = !!me && !isHost && me.cash_out_cents !== null && !me.cash_out_approved;
  const leftAt = me?.cash_out_at ?? session.ended_at ?? new Date().toISOString();
  const ran = formatDuration(session.started_at, leftAt);
  const all = Object.values(states);
  const saveText = all.includes('saving') ? 'Saving…' : all.includes('saved') && !all.includes('error') ? '✓ Saved' : null;

  return (
    <Screen scroll footer={<Button title="Done" onPress={() => router.back()} />}>
      {me && summary ? (
        <Card>
          <View style={styles.center}>
            <View style={styles.badgeLine}>
              <Badge title={waiting ? 'Waiting for host' : 'Cashed out'} tone={waiting ? 'gold' : 'muted'} />
              <Text style={styles.detail}>{`${sessionTitle(session, fallbackName)} · ${ran}`}</Text>
            </View>
            {summary.resultCents !== null ? (
              <Text style={[styles.result, tone && { color: colors[tone] }]}>{formatMoney(summary.resultCents, currency, { sign: true })}</Text>
            ) : null}
          </View>
          {summary.rows.length > 0 ? <ScoreBoard rows={summary.rows} /> : null}
        </Card>
      ) : null}
      {me ? (
        <>
          <View style={styles.sectionLine}>
            <SectionTitle>Your post</SectionTitle>
            {saveText ? <Text style={[styles.saved, saveText === 'Saving…' && styles.saving]}>{saveText}</Text> : null}
          </View>
          <FormGroup>
            <LogEditor
              key={`title:${session.id}`}
              label="Headline"
              placeholder="Rivered twice and still up"
              initial={me.post_title}
              onSave={(t) => setMyPostTitle(session.id, t)}
              maxLength={80}
              multiline={false}
              variant="row"
              onStateChange={trackTitle}
            />
            <LogEditor
              key={`me:${session.id}`}
              label="Caption"
              placeholder="How did the night go?"
              initial={me.log}
              onSave={(t) => setMyLog(session.id, t)}
              variant="area"
              onStateChange={trackLog}
            />
          </FormGroup>
        </>
      ) : null}
      <SessionPhotos sessionId={session.id} players={players} myUserId={profile?.id ?? null} isHost={isHost} canAdd={!!me} grid />
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', gap: space.xs, marginBottom: space.sm },
  badgeLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap', justifyContent: 'center' },
  detail: { color: colors.muted, fontSize: 14 },
  result: { color: colors.text, fontSize: 40, fontWeight: '800', fontVariant: ['tabular-nums'] },
  sectionLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  saved: { color: colors.win, fontSize: 13, fontWeight: '700' },
  saving: { color: colors.muted },
});
