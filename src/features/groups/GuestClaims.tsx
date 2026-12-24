import { Alert, StyleSheet, Text, View } from 'react-native';

import { dropGuestClaim, type GuestClaim } from '../../api/claims';
import { mergeGuest } from '../../api/guests';
import { toApiError } from '../../api/rpc';
import { Avatar } from '../../ui/Avatar';
import { SectionTitle } from '../../ui/Card';
import { Pill } from '../../ui/Pill';
import { colors, radius, space } from '../../ui/theme';
import { mergeErrorMessage } from '../people/GuestScreen';

/** For owners and admins, on Members' Guests tab: members who say a guest was them. Confirming merges the guest. */
export function GuestClaims({ claims, onChange }: { claims: GuestClaim[]; onChange(): Promise<unknown> }) {
  if (claims.length === 0) return null;

  function confirm(c: GuestClaim) {
    Alert.alert(
      `Was ${c.guestName} really ${c.userName}?`,
      `${c.guestName}'s sessions and results move to ${c.userName}'s account, and the guest is removed. This can't be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Yes, merge them',
          onPress: () =>
            void mergeGuest(c.guestId, c.userId).then(onChange, (e: unknown) => {
              const err = toApiError(e);
              Alert.alert("Couldn't merge", mergeErrorMessage(err.code, err.detail, c.guestName, c.userName));
            }),
        },
      ],
    );
  }

  return (
    <>
      <SectionTitle>{`Is this them? · ${claims.length}`}</SectionTitle>
      <View style={styles.card}>
        {claims.map((c, i) => (
          <View key={c.userId} style={[styles.row, i > 0 && styles.divider]}>
            <Avatar name={c.userName} size={38} />
            <View style={styles.flex}>
              <Text style={styles.name}>{c.userName}</Text>
              <Text style={styles.detail}>{`Says they were ${c.guestName}`}</Text>
            </View>
            <Pill title="Confirm" primary onPress={() => confirm(c)} label={`Confirm ${c.userName} was ${c.guestName}`} />
            <Pill
              title="✕"
              onPress={() =>
                void dropGuestClaim(c.groupId, c.userId).then(onChange, () => Alert.alert('Something went wrong', 'Check your connection and try again.'))
              }
              label={`${c.userName} wasn't ${c.guestName}`}
            />
          </View>
        ))}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.accent,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm + 2 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  flex: { flex: 1, gap: 2, minWidth: 0 },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  detail: { color: colors.muted, fontSize: 13 },
});
