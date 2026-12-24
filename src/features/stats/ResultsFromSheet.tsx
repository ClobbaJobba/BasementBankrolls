import DateTimePicker from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';

import { getGroupBoard, type Season } from '../../api/groupPage';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { SectionTitle } from '../../ui/Card';
import { FormGroup } from '../../ui/FormGroup';
import { PickList } from '../../ui/PickList';
import { colors, space } from '../../ui/theme';
import { ALL_TIME, nightsText, seasonLine } from '../groups/seasons';
import type { BoardPeriod } from './LeaderboardSection';

/** "Show results from": every season with its dates and who leads or won, all time, or your own dates. */
export function ResultsFromSheet({
  groupId,
  seasons,
  period,
  now,
  onPick,
  onClose,
}: {
  groupId: string;
  seasons: Season[];
  period: BoardPeriod;
  now: Date;
  onPick(period: BoardPeriod): void;
  onClose(): void;
}) {
  const [custom, setCustom] = useState(period.kind === 'custom');
  const [from, setFrom] = useState(() => (period.kind === 'custom' ? period.from : new Date(now.getFullYear(), now.getMonth() - 1, now.getDate())));
  const [to, setTo] = useState(() => (period.kind === 'custom' ? period.to : now));
  const all = useAsync(() => getGroupBoard(groupId, ALL_TIME), [groupId]);
  const since = all.data?.firstNight ? new Date(all.data.firstNight).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : null;
  const value = custom ? 'custom' : period.kind === 'season' ? period.season.id : period.kind;

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <ScrollView style={styles.sheet} contentContainerStyle={styles.content}>
        <Text style={styles.title} accessibilityRole="header">
          Show results from
        </Text>
        {seasons.length > 0 ? (
          <>
            <SectionTitle>Seasons</SectionTitle>
            <PickList
              label="Seasons"
              options={seasons.map((s) => ({ value: s.id, title: s.name, detail: seasonLine(s, now) }))}
              value={value}
              onChange={(id) => {
                const season = seasons.find((s) => s.id === id);
                if (season) onPick({ kind: 'season', season });
              }}
            />
          </>
        ) : null}
        <SectionTitle>Any time</SectionTitle>
        <PickList
          label="Any time"
          options={[
            { value: 'all', title: 'All time', detail: all.data && since ? `${nightsText(all.data.nights)} since ${since}` : null },
            { value: 'custom', title: 'Custom dates', detail: 'Pick a start and an end' },
          ]}
          value={value}
          onChange={(v) => (v === 'all' ? onPick({ kind: 'all' }) : setCustom(true))}
        />
        {custom ? (
          <>
            <FormGroup>
              <View style={styles.line}>
                <Text style={styles.label}>From</Text>
                <DateTimePicker value={from} mode="date" display="compact" maximumDate={to} onChange={(_e, d) => d && setFrom(d)} accessibilityLabel="From" />
              </View>
              <View style={styles.line}>
                <Text style={styles.label}>To</Text>
                <DateTimePicker value={to} mode="date" display="compact" minimumDate={from} onChange={(_e, d) => d && setTo(d)} accessibilityLabel="To" />
              </View>
            </FormGroup>
            <Button title="Show these dates" onPress={() => onPick({ kind: 'custom', from, to })} />
          </>
        ) : null}
        <Button title="Close" variant="secondary" onPress={onClose} />
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.md, gap: space.md, paddingBottom: space.xl },
  title: { color: colors.text, fontSize: 20, fontWeight: '800', textAlign: 'center', marginTop: space.sm },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, paddingVertical: space.sm },
  label: { color: colors.text, fontSize: 16 },
});
