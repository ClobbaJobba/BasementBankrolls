import { useState } from 'react';
import { Alert, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';

import { claimGuest, dropGuestClaim, type GuestClaim } from '../../api/claims';
import type { Guest } from '../../api/guests';
import { toApiError } from '../../api/rpc';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Pill } from '../../ui/Pill';
import { colors, radius, space } from '../../ui/theme';

/** Why a claim didn't go through, in words. */
export function claimErrorText(code: string, detail?: string): string {
  switch (code) {
    case 'both_in_session':
      return `You both played ${detail ?? 'the same session'}, so that guest can't have been you.`;
    case 'not_found':
      return 'That guest has already been merged into an account.';
    default:
      return 'Check your connection and try again.';
  }
}

/**
 * On a group's page, for a member who hasn't played there under their own account yet: pick
 * which guest you were, and an owner or admin confirms it so those sessions become yours.
 * While that's waiting it says so, with a way to take it back.
 */
export function ClaimGuest({
  groupId,
  myId,
  guests,
  claim,
  onChange,
}: {
  groupId: string;
  myId: string;
  guests: Guest[];
  /** Your claim in this group, if you've made one. */
  claim: GuestClaim | null;
  onChange(): Promise<unknown>;
}) {
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function pick(guest: Guest) {
    setBusy(guest.id);
    setProblem(null);
    try {
      await claimGuest(guest.id);
      setPicking(false);
      await onChange();
    } catch (e) {
      const err = toApiError(e);
      setProblem(claimErrorText(err.code, err.detail));
    } finally {
      setBusy(null);
    }
  }

  function takeBack() {
    void dropGuestClaim(groupId, myId).then(onChange, () => Alert.alert('Something went wrong', 'Check your connection and try again.'));
  }

  if (claim) {
    return (
      <Card>
        <Text style={styles.title}>{`Waiting to confirm you're ${claim.guestName}`}</Text>
        <Text style={styles.message}>{`Once an owner or admin says yes, ${claim.guestName}'s sessions and results become yours.`}</Text>
        <Button title="Take it back" variant="secondary" onPress={takeBack} />
      </Card>
    );
  }
  return (
    <>
      <Card>
        <Text style={styles.title}>Played here before?</Text>
        <Text style={styles.message}>If someone tracked you as a guest, pick your name and those sessions can come with you.</Text>
        <Button title="Find my name" variant="secondary" onPress={() => setPicking(true)} />
      </Card>
      {picking ? (
        <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setPicking(false)}>
          <ScrollView style={styles.sheet} contentContainerStyle={styles.content}>
            <Text style={styles.sheetTitle} accessibilityRole="header">
              Which one was you?
            </Text>
            <Text style={styles.message}>An owner or admin confirms it before anything moves.</Text>
            <View style={styles.list}>
              {guests.map((g, i) => (
                <View key={g.id} style={[styles.row, i > 0 && styles.divider]}>
                  <Avatar name={g.displayName} size={38} />
                  <View style={styles.flex}>
                    <Text style={styles.name}>{g.displayName}</Text>
                    <Text style={styles.detail}>{`${g.sessionsPlayed} ${g.sessionsPlayed === 1 ? 'session' : 'sessions'}`}</Text>
                  </View>
                  <Pill title="That's me" primary busy={busy === g.id} onPress={() => void pick(g)} label={`I was ${g.displayName}`} />
                </View>
              ))}
            </View>
            {problem ? <Text style={styles.error}>{problem}</Text> : null}
            <Button title="Cancel" variant="secondary" onPress={() => setPicking(false)} />
          </ScrollView>
        </Modal>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.text, fontSize: 17, fontWeight: '700' },
  message: { color: colors.muted, fontSize: 15, lineHeight: 21 },
  sheet: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.md, gap: space.md, paddingBottom: space.xl },
  sheetTitle: { color: colors.text, fontSize: 22, fontWeight: '700', marginTop: space.sm },
  list: {
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 4, paddingVertical: space.sm + 2 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  flex: { flex: 1, gap: 2, minWidth: 0 },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  detail: { color: colors.muted, fontSize: 13 },
  error: { color: colors.danger, fontSize: 14 },
});
