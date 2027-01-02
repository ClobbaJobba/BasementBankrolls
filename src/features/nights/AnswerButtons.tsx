import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { NightAnswer } from '../../api/nights';
import { colors, radius } from '../../ui/theme';
import { answerNight } from './actions';

const ANSWERS: { key: NightAnswer; title: string }[] = [
  { key: 'in', title: 'In' },
  { key: 'maybe', title: 'Maybe' },
  { key: 'out', title: 'Out' },
];

/** In / Maybe / Out for a game night. It looks like SegmentedTabs, with none picked until you answer. */
export function AnswerButtons({
  nightId,
  answer,
  onAnswered,
  confirm,
}: {
  nightId: string;
  answer: NightAnswer | null;
  onAnswered(): unknown;
  /** Asked before saving; false keeps the old answer. */
  confirm?(next: NightAnswer): Promise<boolean>;
}) {
  const [saving, setSaving] = useState<NightAnswer | null>(null);
  // Shows your tap straight away; it goes back if it couldn't be saved.
  const shown = saving ?? answer;
  async function pick(next: NightAnswer) {
    if (saving || next === answer) return;
    if (confirm && !(await confirm(next))) return;
    setSaving(next);
    if (await answerNight(nightId, next)) await onAnswered();
    setSaving(null);
  }
  return (
    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel="Are you in?">
      {ANSWERS.map((a) => {
        const on = a.key === shown;
        return (
          <Pressable
            key={a.key}
            accessibilityRole="radio"
            accessibilityLabel={a.title}
            accessibilityState={{ selected: on, checked: on, busy: saving === a.key }}
            onPress={() => void pick(a.key)}
            style={({ pressed }) => [styles.button, on && styles.on, pressed && styles.pressed]}
          >
            <Text style={[styles.text, on && styles.textOn]}>{a.title}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', padding: 3, gap: 3, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  button: { flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  on: { backgroundColor: colors.accent },
  pressed: { opacity: 0.6 },
  text: { color: colors.text, fontSize: 15, fontWeight: '700' },
  textOn: { color: colors.background },
});
