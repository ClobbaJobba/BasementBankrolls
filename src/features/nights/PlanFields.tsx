import DateTimePicker from '@react-native-community/datetimepicker';
import { StyleSheet, Text, View } from 'react-native';

import { SectionTitle } from '../../ui/Card';
import { FormGroup } from '../../ui/FormGroup';
import { StepperRow } from '../../ui/Stepper';
import { TextField } from '../../ui/TextField';
import { colors, space } from '../../ui/theme';
import { stepSeats, type NightPlan } from './plan';

/** When and where a game is: the part Later has on top of what Now asks. */
export function PlanFields({ plan, onChange }: { plan: NightPlan; onChange(change: Partial<NightPlan>): void }) {
  const at = plan.startsAt;
  const step = (by: 1 | -1) => {
    const seats = stepSeats(plan.seats, by);
    return seats === undefined ? undefined : () => onChange({ seats });
  };
  return (
    <>
      <SectionTitle>When and where</SectionTitle>
      <FormGroup>
        {/* The two pickers each change their half of the same moment. */}
        <View style={styles.line}>
          <Text style={styles.label}>Date</Text>
          <DateTimePicker
            value={at}
            mode="date"
            display="compact"
            minimumDate={new Date()}
            accentColor={colors.accent}
            onChange={(_e, d) => d && onChange({ startsAt: new Date(d.getFullYear(), d.getMonth(), d.getDate(), at.getHours(), at.getMinutes()) })}
            accessibilityLabel="Date"
          />
        </View>
        <View style={styles.line}>
          <Text style={styles.label}>Time</Text>
          <DateTimePicker
            value={at}
            mode="time"
            display="compact"
            accentColor={colors.accent}
            onChange={(_e, d) => d && onChange({ startsAt: new Date(at.getFullYear(), at.getMonth(), at.getDate(), d.getHours(), d.getMinutes()) })}
            accessibilityLabel="Time"
          />
        </View>
        <TextField variant="row" label="Place" placeholder="My place" value={plan.place} onChangeText={(place) => onChange({ place })} maxLength={60} />
        <TextField variant="row" label="Address" placeholder="Only for people who are in" value={plan.address} onChangeText={(address) => onChange({ address })} maxLength={200} />
        <StepperRow label="Seats" value={plan.seats === null ? 'No limit' : String(plan.seats)} onLess={step(-1)} onMore={step(1)} />
        <TextField variant="row" label="Note" placeholder="Bring cash" value={plan.note} onChangeText={(note) => onChange({ note })} maxLength={300} />
      </FormGroup>
    </>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, paddingVertical: space.sm },
  label: { color: colors.text, fontSize: 16 },
});
