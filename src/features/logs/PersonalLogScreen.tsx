import DateTimePicker from '@react-native-community/datetimepicker';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { savePersonalLog } from '../../api/logs';
import { MAX_PHOTOS_PER_PLAYER, pickPhoto, removePhotoFiles, uploadPhoto, type PickedPhoto } from '../../api/photos';
import { toApiError } from '../../api/rpc';
import { OFFENSIVE_TEXT } from '../../lib/offensive';
import { deleteSession, loadSession, type SessionData } from '../../api/sessions';
import { useAuth } from '../../lib/auth';
import { formatMoney, moneyTone, parseMoney } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { Badge } from '../../ui/Badge';
import { SectionTitle } from '../../ui/Card';
import { FormGroup } from '../../ui/FormGroup';
import { HeaderTextButton } from '../../ui/HeaderTextButton';
import { ScoreBoard, type ScoreBoardRow } from '../../ui/ScoreBoard';
import { Dropdown } from '../../ui/Dropdown';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { TextField } from '../../ui/TextField';
import { colors, radius, space } from '../../ui/theme';
import { PhotoGrid } from '../sessions/PhotoGrid';
import { gameTypeOptions } from '../filters/logFilters';
import { SessionPhotos } from '../sessions/SessionPhotos';
import { hasTimes, logTimes } from './logTimes';

/** New log (route /log/new) or edit one of your personal logs (/log/<id>). */
export function PersonalLogScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const existing = useAsync(async () => (isNew ? null : loadSession(id)), [id]);

  if (!isNew && !existing.data) return existing.error ? <ErrorView onRetry={existing.reload} /> : <Loading />;
  return <LogForm key={id} id={isNew ? null : id} existing={existing.data ?? null} />;
}

const at = (h: number) => {
  const d = new Date();
  d.setHours(h, 0, 0, 0);
  return d;
};

function LogForm({ id, existing }: { id: string | null; existing: SessionData | null }) {
  const { profile } = useAuth();
  const me = existing?.players.find((p) => p.user_id === profile?.id) ?? null;
  // A log's result is cash-out minus buy-in, so the buy-in is what's left of the cash-out after the result.
  const myResult = me ? (existing?.results ?? []).filter((r) => r.player_id === me.id).reduce((s, r) => s + r.result_cents, 0) : 0;
  const savedBuyIn = me && me.cash_out_cents !== null ? me.cash_out_cents - myResult : null;
  const gameTypes = gameTypeOptions();
  const started = existing ? new Date(existing.session.started_at) : new Date();
  const timed = existing ? hasTimes(existing.session.started_at, existing.session.ended_at) : false;
  const cents = (c: number | null | undefined) => (c === null || c === undefined ? '' : (c / 100).toFixed(2));

  const [name, setName] = useState(existing?.session.name ?? '');
  const [gameKind, setGameKind] = useState(existing?.session.game_kind ?? gameTypes[0]?.key ?? '');
  const [day, setDay] = useState(started);
  const [withTimes, setWithTimes] = useState(timed);
  const [start, setStart] = useState(timed ? started : at(19));
  const [end, setEnd] = useState(timed && existing?.session.ended_at ? new Date(existing.session.ended_at) : at(23));
  const [buyIn, setBuyIn] = useState(cents(savedBuyIn || null));
  const [cashOut, setCashOut] = useState(cents(me?.cash_out_cents));
  const [note, setNote] = useState(me?.log ?? '');
  const [busy, setBusy] = useState(false);
  // Photos for a new log wait on the phone until the log is posted.
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);

  const buyInParsed = parseMoney(buyIn);
  const cashOutParsed = parseMoney(cashOut);
  const result = buyInParsed.ok && cashOutParsed.ok ? cashOutParsed.cents - buyInParsed.cents : null;

  const canPost = !!name.trim() && buyInParsed.ok && buyInParsed.cents > 0 && cashOutParsed.ok && cashOut.trim() !== '';

  async function save() {
    if (!canPost || !buyInParsed.ok || !cashOutParsed.ok) return;
    setBusy(true);
    try {
      const savedId = await savePersonalLog(id, {
        name,
        gameKind,
        ...logTimes(day, withTimes ? { start, end } : null),
        buyInCents: buyInParsed.cents,
        cashOutCents: cashOutParsed.cents,
        note,
      });
      if (!id && photos.length > 0 && profile) {
        try {
          for (const photo of photos) await uploadPhoto(savedId, profile.id, photo);
        } catch {
          // The log is saved; open it so the missing photo can be added again.
          Alert.alert('Your log is posted', "A photo didn't upload. You can add it again here.");
          router.replace(`/log/${savedId}`);
          return;
        }
      }
      router.back();
    } catch (e) {
      const code = toApiError(e).code;
      Alert.alert(
        "Couldn't save the log",
        code === 'text_too_long' ? 'Keep the name under 60 characters and the note under 2,000.' : code === 'offensive_words' ? OFFENSIVE_TEXT : 'Check your connection and try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function addPhoto() {
    try {
      const picked = await pickPhoto();
      if (picked) setPhotos((p) => [...p, picked]);
    } catch {
      Alert.alert("Couldn't open your photos", 'Check that the app is allowed to use your photo library.');
    }
  }

  function confirmDelete() {
    if (!id) return;
    Alert.alert('Delete this log?', 'It comes off your Bankroll and your logs. This can\'t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete log',
        style: 'destructive',
        onPress: async () => {
          try {
            await removePhotoFiles(await deleteSession(id));
            router.back();
          } catch {
            Alert.alert("Couldn't delete the log", 'Check your connection and try again.');
          }
        },
      },
    ]);
  }

  const tone = result === null ? undefined : moneyTone(result);
  const gameLabel = gameTypes.find((g) => g.key === gameKind)?.label ?? '';
  const dayText = day.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  const time = (d: Date) => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const board: ScoreBoardRow[] = [
    { label: 'Bought in', value: buyInParsed.ok && buyIn.trim() ? formatMoney(buyInParsed.cents, 'USD') : '—' },
    { label: 'Cashed out', value: cashOutParsed.ok && cashOut.trim() ? formatMoney(cashOutParsed.cents, 'USD') : '—', tone: 'gold' },
    ...(withTimes ? [{ label: 'Played', value: `${time(start)} – ${time(end)}` }] : []),
  ];

  return (
    <Screen scroll>
      <Stack.Screen
        options={{
          title: id ? 'Edit log' : 'New log',
          headerLeft: () => <HeaderTextButton title="Cancel" onPress={() => router.back()} />,
          headerRight: () => (
            <HeaderTextButton title={id ? 'Save' : 'Post'} bold busy={busy} disabled={!canPost} onPress={() => void save()} />
          ),
        }}
      />
      <View style={styles.hero}>
        <View style={styles.heroLine}>
          {gameLabel ? <Badge title={gameLabel} /> : null}
          <Text style={styles.detail} numberOfLines={1}>
            {name.trim() ? `${name.trim()} · ${dayText}` : dayText}
          </Text>
        </View>
        <Text style={[styles.big, tone ? { color: colors[tone] } : result === null && styles.muted]}>
          {formatMoney(result ?? 0, 'USD', { sign: result !== null && result !== 0 })}
        </Text>
        <View style={styles.stretch}>
          <ScoreBoard rows={board} />
        </View>
      </View>

      <SectionTitle>Game</SectionTitle>
      <FormGroup>
        <TextField variant="row" label="Name" placeholder="Bellagio 1/2" value={name} onChangeText={setName} maxLength={60} />
        <View style={styles.line}>
          <Text style={styles.label}>Game type</Text>
          <Dropdown label="Game type" single options={gameTypes} selected={[gameKind]} onChange={(k) => k[0] && setGameKind(k[0])} />
        </View>
        <View style={styles.line}>
          <Text style={styles.label}>Date</Text>
          <DateTimePicker
            value={day}
            mode="date"
            display="compact"
            maximumDate={new Date()}
            onChange={(_e, d) => d && setDay(d)}
            accessibilityLabel="Date played"
          />
        </View>
        <View style={styles.line}>
          <Text style={styles.label}>Start and end times</Text>
          <Switch value={withTimes} onValueChange={setWithTimes} accessibilityLabel="Add start and end times" />
        </View>
        {withTimes ? (
          <View style={styles.line}>
            <Text style={styles.label}>From</Text>
            <View style={styles.times}>
              <DateTimePicker value={start} mode="time" display="compact" onChange={(_e, d) => d && setStart(d)} accessibilityLabel="Start time" />
              <Text style={styles.to}>to</Text>
              <DateTimePicker value={end} mode="time" display="compact" onChange={(_e, d) => d && setEnd(d)} accessibilityLabel="End time" />
            </View>
          </View>
        ) : null}
      </FormGroup>

      <SectionTitle>Money</SectionTitle>
      <FormGroup>
        <TextField variant="row" label="Total buy-in" value={buyIn} onChangeText={setBuyIn} keyboardType="decimal-pad" placeholder="0.00" />
        <TextField variant="row" label="Cash-out" value={cashOut} onChangeText={setCashOut} keyboardType="decimal-pad" placeholder="0.00" />
      </FormGroup>

      <SectionTitle>Your post</SectionTitle>
      <FormGroup>
        <TextField variant="area" label="Caption" placeholder="How did the night go?" value={note} onChangeText={setNote} multiline maxLength={2000} />
      </FormGroup>

      {id && existing ? (
        <SessionPhotos sessionId={id} players={existing.players} myUserId={profile?.id ?? null} isHost canAdd grid />
      ) : (
        <>
          <SectionTitle>Photos</SectionTitle>
          <PhotoGrid
            tiles={photos.map((p, i) => ({
              key: p.uri,
              url: p.uri,
              label: 'Photo',
              onLongPress: () =>
                Alert.alert('Remove this photo?', undefined, [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Remove', style: 'destructive', onPress: () => setPhotos((all) => all.filter((_, j) => j !== i)) },
                ]),
            }))}
            add={photos.length < MAX_PHOTOS_PER_PLAYER ? { count: photos.length, max: MAX_PHOTOS_PER_PLAYER, onPress: () => void addPhoto() } : null}
          />
        </>
      )}

      {id && existing ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Delete log" onPress={confirmDelete} style={styles.delete} hitSlop={8}>
          <Text style={styles.deleteText}>Delete log</Text>
        </Pressable>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    alignItems: 'center',
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  heroLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm, maxWidth: '100%' },
  detail: { color: colors.muted, fontSize: 14, flexShrink: 1 },
  big: { color: colors.text, fontSize: 40, fontWeight: '800', fontVariant: ['tabular-nums'], marginTop: 6 },
  muted: { color: colors.muted },
  stretch: { alignSelf: 'stretch', marginTop: space.sm },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm, justifyContent: 'space-between', paddingVertical: space.sm },
  label: { color: colors.text, fontSize: 16 },
  times: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  to: { color: colors.muted, fontSize: 15 },
  delete: { alignSelf: 'center', padding: space.sm, marginTop: space.sm },
  deleteText: { color: colors.loss, fontSize: 15.5, fontWeight: '700' },
});
