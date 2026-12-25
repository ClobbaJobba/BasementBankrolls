import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { endSession, renameSession, setMyLog } from '../../api/sessions';
import { toApiError } from '../../api/rpc';
import { useAuth } from '../../lib/auth';
import { formatSessionTimes } from '../../lib/time';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Card, SectionTitle } from '../../ui/Card';
import { FormGroup } from '../../ui/FormGroup';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { TextField } from '../../ui/TextField';
import { colors, space } from '../../ui/theme';
import { LogEditor } from './LogEditor';
import { SessionPhotos } from './SessionPhotos';
import { differenceMessage, endErrorMessage } from './messages';
import { useLiveSession } from './useLiveSession';

/** The most a session's name (the post's headline) can be, as rename_session allows. */
export const HEADLINE_MAX = 60;

/**
 * End session (route /session/<id>/end): the host's last step. A session gets one post on the
 * feed, the group's, so here the host writes its headline (the session's name, required),
 * and, if they played, their own notes and photos like everyone's Your night. End session
 * saves the name and ends it, including "End anyway" when the bank doesn't add up, then goes
 * back to the session. Any button that ends a session opens this screen.
 */
export function EndSessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const live = useLiveSession(id);
  const [headline, setHeadline] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const [ending, setEnding] = useState(false);

  if (!live.data) return live.error ? <ErrorView onRetry={live.refresh} /> : <Loading />;
  const { session, players, currency } = live.data;
  const name = headline ?? session.name ?? '';
  const me = players.find((p) => p.user_id === profile?.id) ?? null;
  const isHost = session.owner_id === profile?.id;
  const isLive = session.status === 'live';

  if (!isLive || !isHost) {
    return (
      <Screen scroll footer={<Button title="Done" onPress={() => router.back()} />}>
        <Text style={styles.explain}>{isLive ? 'Only the host can end the session.' : 'This session has ended.'}</Text>
      </Screen>
    );
  }

  async function end(withDifference = false) {
    const trimmed = name.trim();
    if (!trimmed) {
      setMissing(true);
      return;
    }
    setEnding(true);
    try {
      if (trimmed !== (session.name ?? '')) await renameSession(session.id, trimmed);
      await endSession(session.id, withDifference);
      await live.refresh();
      router.back();
    } catch (e) {
      const err = toApiError(e);
      if (err.code === 'ledger_mismatch') {
        Alert.alert("The bank doesn't add up", differenceMessage(Number(err.detail ?? 0), currency, live.data?.bankDifferenceNote), [
          { text: 'Fix the numbers', style: 'cancel' },
          { text: 'End anyway', style: 'destructive', onPress: () => void end(true) },
        ]);
        return;
      }
      Alert.alert("Can't end the session yet", endErrorMessage(err.code, err.detail, currency));
    } finally {
      setEnding(false);
    }
  }

  const count = `${players.length} ${players.length === 1 ? 'player' : 'players'}`;
  return (
    <Screen scroll footer={<Button title="End session" variant="danger" onPress={() => void end()} busy={ending} />}>
      <Card>
        <View style={styles.badgeLine}>
          <Badge title="● Live" tone="live" />
          <Text style={styles.detail}>{`${formatSessionTimes(session.started_at, null)} · ${count}`}</Text>
        </View>
        <Text style={styles.explain}>
          {"Ending saves everyone's results to their stats. The session gets one post on the feed, with everyone at the table tagged on it."}
        </Text>
      </Card>

      <SectionTitle>{"The session's post"}</SectionTitle>
      <TextField
        label="Headline"
        placeholder="Big Friday at Bob's"
        value={name}
        onChangeText={(t) => {
          setHeadline(t);
          if (t.trim()) setMissing(false);
        }}
        maxLength={HEADLINE_MAX}
        error={missing ? 'Give the post a headline first.' : undefined}
        hint={missing ? undefined : 'Everyone sees it at the top of the post, and it names the session.'}
        returnKeyType="done"
      />

      {me ? (
        <>
          <SectionTitle>How did your night go?</SectionTitle>
          <Text style={styles.explain}>{"Your notes and photos go on the post next to your name. Everyone else adds theirs on Your night."}</Text>
          <FormGroup>
            <LogEditor
              key={`me:${session.id}`}
              label="Your notes"
              placeholder="Big hands, bad beats, who brought the snacks…"
              initial={me.log}
              onSave={(t) => setMyLog(session.id, t)}
              variant="area"
            />
          </FormGroup>
          <SessionPhotos sessionId={session.id} players={players} myUserId={profile?.id ?? null} isHost canAdd grid />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  badgeLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  detail: { color: colors.muted, fontSize: 14, flexShrink: 1 },
  explain: { color: colors.muted, fontSize: 14, lineHeight: 20, marginTop: space.xs },
});
