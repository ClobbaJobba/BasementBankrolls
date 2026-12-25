import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text } from 'react-native';

import { Button } from '../../ui/Button';
import { colors, space } from '../../ui/theme';
import type { PaidBy } from './bank';
import { PaymentPicker } from './PaymentPicker';

/** Where the host changes which ways of paying a live session accepts. Each tap saves. */
export function PaymentsSheet({
  accepted,
  onSet,
  onClose,
}: {
  accepted: readonly PaidBy[];
  onSet(accepted: PaidBy[]): Promise<unknown>;
  onClose(): void;
}) {
  const [saving, setSaving] = useState(false);
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <ScrollView style={styles.sheet} contentContainerStyle={styles.content}>
        <Text style={styles.title} accessibilityRole="header">
          Payments you accept
        </Text>
        <Text style={styles.message}>How players can pay for a buy-in from now on. Buy-ins already in stay as they are.</Text>
        <PaymentPicker
          value={accepted}
          disabled={saving}
          onChange={(next) => {
            setSaving(true);
            void onSet(next).finally(() => setSaving(false));
          }}
        />
        <Button title="Done" variant="secondary" onPress={onClose} />
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.md, gap: space.md, paddingBottom: space.xl },
  title: { color: colors.text, fontSize: 22, fontWeight: '700', marginTop: space.sm },
  message: { color: colors.muted, fontSize: 15, lineHeight: 21 },
});
