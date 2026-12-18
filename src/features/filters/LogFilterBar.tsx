import { StyleSheet, Text, View } from 'react-native';

import { Dropdown } from '../../ui/Dropdown';
import { colors, space } from '../../ui/theme';
import { gameTypeOptions, sourceOptions, type LogFilters } from './logFilters';

/** "Filters: [Game types ▾] [All logs ▾]", used on Logs and on Stats' Win / Loss. */
export function LogFilterBar({
  filters,
  onChange,
  groups,
  label = 'Filters:',
}: {
  filters: LogFilters;
  onChange(f: LogFilters): void;
  groups: { id: string; name: string }[];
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
      <Dropdown
        label="Logs"
        emptyText="All logs"
        title="Which logs"
        allLabel="All logs"
        options={sourceOptions(groups)}
        selected={filters.sources}
        onChange={(sources) => onChange({ ...filters, sources })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  label: { color: colors.muted, fontSize: 14, fontWeight: '600' },
});
