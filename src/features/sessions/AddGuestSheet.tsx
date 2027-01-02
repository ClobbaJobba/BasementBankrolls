import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { addGuest, GUEST_NAME_MAX, listBusyGuestIds, listMyGuests, type Guest } from '../../api/guests';
import { toApiError } from '../../api/rpc';
import { OFFENSIVE_TEXT } from '../../lib/offensive';
import { formatMoney } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Pill } from '../../ui/Pill';
import { colors, radius, space } from '../../ui/theme';

/** A guest's record in one line, e.g. "6 sessions · -$40.00", or "No sessions yet". */
export function guestRecord(g: Pick<Guest, 'sessionsPlayed' | 'resultCents' | 'currency'>): string {
  if (g.sessionsPlayed === 0) return 'No sessions yet';
  const sessions = `${g.sessionsPlayed} ${g.sessionsPlayed === 1 ? 'session' : 'sessions'}`;
  return g.resultCents === null ? sessions : `${sessions} · ${formatMoney(g.resultCents, g.currency, { sign: true })}`;
}

/**
 * The host's (or a co-host's) Add a guest sheet in a live session: the group's guests who aren't at this
 * table yet, each with their record and Seat (or Busy while they're in another live
 * session), and a box to make a new guest and seat them in one go. Mount it only while it's
 * open: it loads the guests when it mounts.
 *
 * With `night` it's Hold a seat on a game night instead: guests already coming say so, and being in
 * a live session right now doesn't matter.
 */
export function AddGuestSheet({
  groupId,
  groupName,
  seatedGuestIds,
  night,
  onSeat,
  onClose,
}: {
  groupId: string;
  groupName: string;
  /** Guests already in this session, left off the list. */
  seatedGuestIds: string[];
  /** Holding a seat on this game night, rather than seating someone at the table now. */
  night?: { seats: number | null; comingIds: string[] };
  /** Seats the guest; rejects with the database's error if it can't. */
  onSeat(guestId: string): Promise<void>;
  onClose(): void;
}) {
  const lists = useAsync(async () => {
    const guests = (await listMyGuests()).filter((g) => g.groupId === groupId && !seatedGuestIds.includes(g.id));
    return { guests, busy: night ? [] : await listBusyGuestIds(guests.map((g) => g.id)) };
    // Loaded once each time the sheet opens (it's only mounted while open).
  }, []);
  const guests = lists.data?.guests ?? null;
  const busy = night?.comingIds ?? lists.data?.busy ?? [];
  const verb = night ? 'Hold' : 'Seat';
  const failed = !lists.loading && !lists.data;
  const [working, setWorking] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  async function seat(guestId: string) {
    setWorking(guestId);
    setProblem(null);
    try {
      await onSeat(guestId);
      onClose();
    } catch (e) {
      setProblem(
        toApiError(e).code === 'guest_in_live_session'
          ? "They're in another live session. Cash them out there first."
          : toApiError(e).code === 'night_closed'
            ? 'This game has already started or been called off.'
            : night
              ? "Couldn't hold the seat. Check your connection and try again."
              : "Couldn't add the guest. Check your connection and try again.",
      );
    } finally {
      setWorking(null);
    }
  }

  async function addNew() {
    const trimmed = name.trim();
    if (!trimmed) return;
    setWorking('new');
    setProblem(null);
    let guestId: string;
    try {
      guestId = await addGuest(groupId, trimmed);
    } catch (e) {
      const { code } = toApiError(e);
      setProblem(
        code === 'invalid_name' ? `Give them a name up to ${GUEST_NAME_MAX} characters.` : code === 'offensive_words' ? OFFENSIVE_TEXT : "Couldn't add the guest. Check your connection and try again.",
      );
      setWorking(null);
      return;
    }
    await seat(guestId);
  }

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <ScrollView style={styles.sheet} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <Text style={styles.title} accessibilityRole="header">
          {night ? 'Hold a seat' : 'Add a guest'}
        </Text>
        <Text style={styles.message}>
          {night
            ? `For a friend who isn't on the app. ${night.seats === null ? "They count as in" : `They count toward the ${night.seats} seats`}, and they're at the table when the game starts.`
            : `Someone at the table without an account. You enter their buy-ins and cash-out, and their results stay with them in ${groupName}.`}
        </Text>
        {guests && guests.length > 0 ? (
          <>
            <Text style={styles.section}>{`${groupName}'s guests`}</Text>
            <View style={styles.card}>
              {guests.map((g, i) => {
                const isBusy = busy.includes(g.id);
                return (
                  <View key={g.id} style={[styles.row, i > 0 && styles.divider, isBusy && styles.dim]}>
                    <Avatar name={g.displayName} size={36} />
                    <View style={styles.flex}>
                      <Text style={styles.name}>{g.displayName}</Text>
                      <Text style={styles.detail}>{night ? guestRecord({ ...g, resultCents: null }) : isBusy ? 'In another live session' : guestRecord(g)}</Text>
                    </View>
                    {isBusy ? (
                      <Text style={styles.busy}>{night ? 'Coming' : 'Busy'}</Text>
                    ) : (
                      <Pill title={verb} primary busy={working === g.id} onPress={() => void seat(g.id)} label={night ? `Hold a seat for ${g.displayName}` : `Seat ${g.displayName}`} />
                    )}
                  </View>
                );
              })}
            </View>
          </>
        ) : null}
        {guests === null && !failed ? <Text style={styles.detail}>{"Loading the group's guests…"}</Text> : null}
        {failed ? <Text style={styles.detail}>{"Couldn't load the group's guests. You can still add a new one."}</Text> : null}
        <Text style={styles.section}>New guest</Text>
        <View style={styles.newRow}>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Their name"
            placeholderTextColor={colors.muted}
            maxLength={GUEST_NAME_MAX}
            returnKeyType="done"
            onSubmitEditing={() => void addNew()}
            accessibilityLabel="New guest's name"
            style={styles.input}
          />
          <Pill title={night ? verb : 'Add'} primary busy={working === 'new'} onPress={() => void addNew()} label={night ? 'Hold a seat for the new guest' : 'Add and seat the new guest'} />
        </View>
        {problem ? <Text style={styles.error}>{problem}</Text> : null}
        <Button title="Cancel" variant="secondary" onPress={onClose} />
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.md, gap: space.md, paddingBottom: space.xl },
  title: { color: colors.text, fontSize: 22, fontWeight: '700', marginTop: space.sm },
  message: { color: colors.muted, fontSize: 15, lineHeight: 21 },
  section: { color: colors.muted, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: space.md - 2,
    paddingVertical: space.xs,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 4, paddingVertical: space.sm + 2 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  dim: { opacity: 0.5 },
  flex: { flex: 1, minWidth: 0 },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  detail: { color: colors.muted, fontSize: 13.5 },
  busy: { color: colors.muted, fontSize: 14, fontWeight: '800', paddingHorizontal: space.sm },
  newRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingLeft: space.md,
    paddingRight: space.sm,
    height: 48,
  },
  input: { flex: 1, color: colors.text, fontSize: 16 },
  error: { color: colors.danger, fontSize: 14 },
});
