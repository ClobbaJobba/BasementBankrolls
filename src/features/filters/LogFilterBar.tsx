import { StyleSheet, Text, View } from 'react-native';

import { Dropdown } from '../../ui/Dropdown';
import { colors, space } from '../../ui/theme';
import { gameTypeOptions, sourceOptions, type LogFilters } from './logFilters';

/** "Filters: [Game types ▾] [All groups ▾]", over a list of past games. Without `groups`, just the game types. */
export function LogFilterBar({
  filters,
  onChange,
  groups,
  label = 'Filters:',
}: {
  filters: LogFilters;
  onChange(f: LogFilters): void;
  groups?: { id: string; name: string }[];
  label?: string;
}) {
  return (
    <View style={styles.row}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <Dropdown
        label="Game types"
        allLabel="All game types"
        options={gameTypeOptions()}
        selected={filters.gameKinds}
        onChange={(gameKinds) => onChange({ ...filters, gameKinds })}
      />
      {groups ? (
        <Dropdown
          label="Groups"
          emptyText="All groups"
          title="Which games"
          allLabel="All groups"
          options={sourceOptions(groups)}
          selected={filters.sources}
          onChange={(sources) => onChange({ ...filters, sources })}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  label: { color: colors.muted, fontSize: 14, fontWeight: '600' },
});
