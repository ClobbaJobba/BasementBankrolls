import DateTimePicker from '@react-native-community/datetimepicker';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { deleteSeason, listSeasons, saveSeason, type Season } from '../../api/groupPage';
import { toApiError, type ApiError } from '../../api/rpc';
import { OFFENSIVE_TEXT } from '../../lib/offensive';
import { useAsync } from '../../lib/useAsync';
import { SectionTitle } from '../../ui/Card';
import { FormGroup } from '../../ui/FormGroup';
import { HeaderTextButton } from '../../ui/HeaderTextButton';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { TextField } from '../../ui/TextField';
import { colors, space } from '../../ui/theme';
import { deviceTimeZone } from '../stats/viewLabel';
import { dayFrom, dayText, seasonLine } from './seasons';

export function seasonErrorText(e: Pick<ApiError, 'code' | 'detail'>): string {
  switch (e.code) {
    case 'season_overlaps':
      return `Those dates overlap ${e.detail ?? 'another season'}. Seasons can't share a day.`;
    case 'invalid_name':
      return 'Give the season a name.';
    case 'invalid_dates':
      return 'The season has to end on or after the day it starts.';
    case 'text_too_long':
      return 'Keep the name to 40 characters.';
    case 'not_allowed':
      return 'Only the group owner or an admin can do that.';
    case 'offensive_words':
      return OFFENSIVE_TEXT;
    default:
      return 'Check your connection and try again.';
  }
}

/** A new season starts the day after the last one ends (or today) and runs ten weeks. */
export function defaultSeasonDates(seasons: Pick<Season, 'endsOn'>[], now: Date): { from: Date; to: Date } {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const next = seasons.map((s) => dayFrom(s.endsOn)).reduce((a, b) => (b > a ? b : a), new Date(0));
  const from = next >= today ? new Date(next.getFullYear(), next.getMonth(), next.getDate() + 1) : today;
  return { from, to: new Date(from.getFullYear(), from.getMonth(), from.getDate() + 69) };
}

/**
 * Seasons (route /group/<id>/seasons, from Manage): name a stretch of dates and the
 * leaderboard keeps standings for it. Create and Save are in the header. Tapping one of the seasons below edits it.
 */
export function SeasonsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const state = useAsync(() => listSeasons(id), [id]);
  const [editing, setEditing] = useState<Season | null>(null);
  if (!state.data) return state.error ? <ErrorView onRetry={state.reload} /> : <Loading />;
  const seasons = state.data;
  const now = new Date();
  return (
    <Screen scroll>
      <SectionTitle>{editing ? 'Change season' : 'New season'}</SectionTitle>
      <SeasonForm
        // A fresh form for each season picked, and after one is saved.
        key={editing?.id ?? `new:${seasons.length}`}
        groupId={id}
        season={editing}
        seasons={seasons}
        onDone={async () => {
          setEditing(null);
          await state.reload();
        }}
        onCancel={() => setEditing(null)}
      />
      {seasons.length > 0 ? (
        <>
          <SectionTitle>Your seasons</SectionTitle>
          <FormGroup>
            {seasons.map((s) => (
              <Pressable
                key={s.id}
                accessibilityRole="button"
                accessibilityLabel={`Change ${s.name}`}
                onPress={() => setEditing(s)}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
              >
                <View style={styles.flex}>
                  <Text style={styles.name}>{s.name}</Text>
                  <Text style={styles.note}>{seasonLine(s, now)}</Text>
                </View>
                <Text style={styles.chevron}>›</Text>
              </Pressable>
            ))}
          </FormGroup>
        </>
      ) : null}
      <Text style={styles.note}>{"Nights between seasons still count toward all time. Changing a season's dates updates its standings."}</Text>
    </Screen>
  );
}

function SeasonForm({ groupId, season, seasons, onDone, onCancel }: { groupId: string; season: Season | null; seasons: Season[]; onDone(): Promise<void>; onCancel(): void }) {
  const [start] = useState(() => (season ? { from: dayFrom(season.startsOn), to: dayFrom(season.endsOn) } : defaultSeasonDates(seasons, new Date())));
  const [name, setName] = useState(season?.name ?? '');
  const [from, setFrom] = useState(start.from);
  const [to, setTo] = useState(start.to);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setProblem(null);
    try {
      await action();
      await onDone();
    } catch (e) {
      setProblem(seasonErrorText(toApiError(e)));
    } finally {
      setBusy(false);
    }
  }
  const save = () =>
    void run(() => saveSeason(groupId, { ...(season ? { id: season.id } : {}), name: name.trim(), startsOn: dayText(from), endsOn: dayText(to), timeZone: deviceTimeZone() }));
  function remove() {
    if (!season) return;
    Alert.alert(`Delete ${season.name}?`, 'Its standings go away. The nights and results stay.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void run(() => deleteSeason(season.id)) },
    ]);
  }

  return (
    <>
      <Stack.Screen
        options={{
          headerLeft: season ? () => <HeaderTextButton title="Cancel" onPress={onCancel} /> : undefined,
          headerRight: () => <HeaderTextButton title={season ? 'Save' : 'Create'} bold busy={busy} disabled={!name.trim()} onPress={save} />,
        }}
      />
      <FormGroup>
        <TextField variant="row" label="Name" placeholder="Spring 2027" value={name} onChangeText={setName} maxLength={40} />
        <View style={styles.line}>
          <Text style={styles.label}>Starts</Text>
          <DateTimePicker
            value={from}
            mode="date"
            display="compact"
            onChange={(_e, d) => {
              if (!d) return;
              setFrom(d);
              if (d > to) setTo(d);
            }}
            accessibilityLabel="Starts"
          />
        </View>
        <View style={styles.line}>
          <Text style={styles.label}>Ends</Text>
          <DateTimePicker value={to} mode="date" display="compact" minimumDate={from} onChange={(_e, d) => d && setTo(d)} accessibilityLabel="Ends" />
        </View>
      </FormGroup>
      <Text style={styles.note}>{"Pick any dates: a quarter, a month, or ten weeks from today. Seasons can't overlap."}</Text>
      {problem ? <Text style={styles.error}>{problem}</Text> : null}
      {season ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Delete season" onPress={remove} hitSlop={8} style={styles.delete}>
          <Text style={styles.deleteText}>Delete season</Text>
        </Pressable>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, paddingVertical: space.sm },
  label: { color: colors.text, fontSize: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm + 4 },
  pressed: { opacity: 0.6 },
  flex: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  chevron: { color: colors.muted, fontSize: 22 },
  note: { color: colors.muted, fontSize: 13.5, lineHeight: 19 },
  error: { color: colors.danger, fontSize: 14 },
  delete: { alignItems: 'center', paddingVertical: space.sm },
  deleteText: { color: colors.loss, fontSize: 16, fontWeight: '700' },
});
