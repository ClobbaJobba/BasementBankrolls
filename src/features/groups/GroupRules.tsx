import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { MAX_BANK_NOTE, MAX_HOUSE_RULES } from '../../api/groups';
import { TextField } from '../../ui/TextField';
import { colors, space } from '../../ui/theme';

/** Rules longer than this start folded, so a long list doesn't push the group page down. */
const FOLD_AT = 140;

const isLong = (text: string) => text.length > FOLD_AT || text.split('\n').length > 3;

/**
 * The rules part of a group's bio: its house rules, and what happens when the bank doesn't
 * match. Shows nothing for a group with neither.
 */
export function GroupRules({ houseRules, bankDifferenceNote }: { houseRules: string | null | undefined; bankDifferenceNote: string | null | undefined }) {
  if (!houseRules && !bankDifferenceNote) return null;
  return (
    <View style={styles.wrap}>
      {houseRules ? <Rule title="House rules" text={houseRules} /> : null}
      {bankDifferenceNote ? <Rule title="If the bank doesn't match" text={bankDifferenceNote} /> : null}
    </View>
  );
}

function Rule({ title, text }: { title: string; text: string }) {
  const [open, setOpen] = useState(false);
  const long = isLong(text);
  return (
    <View style={styles.rule}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.text} numberOfLines={long && !open ? 3 : undefined}>
        {text}
      </Text>
      {long ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${open ? 'Show less of' : 'Read all of'} ${title}`}
          onPress={() => setOpen((o) => !o)}
          hitSlop={8}
        >
          <Text style={styles.more}>{open ? 'Show less' : 'Read all'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** The two boxes for writing them, for a FormGroup on Add a group and Group settings. */
export function HouseRulesField({ value, onChange }: { value: string; onChange(text: string): void }) {
  return (
    <TextField
      variant="area"
      label="House rules"
      value={value}
      onChangeText={onChange}
      maxLength={MAX_HOUSE_RULES}
      multiline
      placeholder="Optional. Start and finish times, rebuys, string bets, phones at the table."
    />
  );
}

export function BankNoteField({ value, onChange }: { value: string; onChange(text: string): void }) {
  return (
    <TextField
      variant="area"
      label="If the bank doesn't match"
      value={value}
      onChangeText={onChange}
      maxLength={MAX_BANK_NOTE}
      multiline
      placeholder="Optional. For example: we recount, then split the difference between everyone."
    />
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.sm, alignSelf: 'stretch' },
  rule: { gap: 2 },
  title: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  text: { color: colors.text, fontSize: 15, lineHeight: 21 },
  more: { color: colors.accent, fontSize: 14, fontWeight: '700', marginTop: 2 },
});
