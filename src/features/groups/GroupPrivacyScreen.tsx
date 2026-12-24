import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Switch, Text, View } from 'react-native';

import { getGroupPage, setAskToJoin, setGroupOnProfile, setGroupVisibility, setMemberView, type GroupVisibility } from '../../api/groupPage';
import { getGroup, getMyGroupRole } from '../../api/groups';
import type { MemberView } from '../../api/types';
import { useAsync } from '../../lib/useAsync';
import { Card, SectionTitle } from '../../ui/Card';
import { FormGroup } from '../../ui/FormGroup';
import { PickList } from '../../ui/PickList';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { colors, space } from '../../ui/theme';

export const visibilityName: Record<GroupVisibility, string> = { public: 'Public', private: 'Private', discreet: 'Discreet' };
const about: Record<GroupVisibility, string> = {
  public: 'Anyone can open the page, follow the group and comment. They see photos and results from finished nights.',
  private: "Only members see the page. A night still shows on a player's own profile, with names hidden from people who don't know them.",
  discreet: "Nothing shows outside the group, not even on players' profiles. The owner chooses what members see of each other.",
};
const memberViews: { value: MemberView; title: string; detail: string }[] = [
  { value: 'full', title: 'Everything', detail: "Everyone's buy-ins, cash-outs and results." },
  { value: 'ranks', title: 'Ranks only', detail: 'Where everyone finished, without the amounts. They still see their own numbers.' },
  { value: 'own', title: 'Just their own numbers', detail: 'Who played, and nothing about how anyone else did.' },
];
const OPTIONS: GroupVisibility[] = ['public', 'private', 'discreet'];

/** What changes, asked before it does. */
export function visibilityQuestion(to: GroupVisibility): { title: string; text: string; yes: string } {
  if (to === 'public') {
    return {
      title: 'Make this group public?',
      text: "Nights that start from now on will show on its page, to anyone. Older nights stay private. Everyone in the group is told, and players with private profiles show by username only, with their stats hidden.",
      yes: 'Make public',
    };
  }
  if (to === 'discreet') {
    return {
      title: 'Make this group discreet?',
      text: "Its nights disappear from everyone's profiles and feeds outside the group straight away.",
      yes: 'Make discreet',
    };
  }
  return { title: 'Make this group private?', text: 'If it was public, its page and nights stop showing to followers straight away.', yes: 'Make private' };
}

/**
 * Privacy (route /group/<id>/privacy). The owner picks who can see the group and, when it's
 * discreet, what its members see of each other's numbers; owners and
 * admins choose whether a public page takes requests to join; and everyone in the group
 * decides whether it shows on their own profile.
 */
export function GroupPrivacyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [busy, setBusy] = useState(false);
  const state = useAsync(async () => {
    const [group, page, role] = await Promise.all([getGroup(id), getGroupPage(id), getMyGroupRole(id)]);
    return { group, page, role };
  }, [id]);
  if (!state.data) return state.error ? <ErrorView onRetry={state.reload} /> : <Loading />;
  const { group, page, role } = state.data;
  const manages = role === 'owner' || role === 'admin';

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
      await state.reload();
    } catch {
      Alert.alert("Couldn't change that", 'Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }
  function choose(to: GroupVisibility) {
    if (to === page.visibility || busy) return;
    const q = visibilityQuestion(to);
    Alert.alert(q.title, q.text, [
      { text: 'Cancel', style: 'cancel' },
      { text: q.yes, onPress: () => void run(() => setGroupVisibility(id, to)) },
    ]);
  }

  return (
    <Screen scroll>
      <SectionTitle>Who can see this group</SectionTitle>
      {role === 'owner' ? (
        <PickList label="Who can see this group" options={OPTIONS.map((v) => ({ value: v, title: visibilityName[v], detail: about[v] }))} value={page.visibility} onChange={choose} />
      ) : (
        <Card>
          <Text style={styles.label}>{visibilityName[page.visibility]}</Text>
          <Text style={styles.note}>{about[page.visibility]}</Text>
        </Card>
      )}
      <Text style={styles.note}>
        {`${role === 'owner' ? '' : 'Only the owner can change this. '}Live games, scheduled nights, addresses, the bank and debts are never public.`}
      </Text>

      {page.visibility === 'discreet' ? (
        <>
          <SectionTitle>What members see</SectionTitle>
          {role === 'owner' ? (
            <PickList
              label="What members see"
              options={memberViews}
              value={page.memberView}
              onChange={(v) => (v === page.memberView || busy ? undefined : void run(() => setMemberView(id, v)))}
            />
          ) : (
            <Card>
              <Text style={styles.label}>{memberViews.find((v) => v.value === page.memberView)?.title}</Text>
              <Text style={styles.note}>{memberViews.find((v) => v.value === page.memberView)?.detail}</Text>
            </Card>
          )}
          <Text style={styles.note}>The owner and admins always see everything, and so does whoever hosts or co-hosts a night, for that night.</Text>
        </>
      ) : null}

      {manages && page.visibility === 'public' ? (
        <>
          <SectionTitle>Joining</SectionTitle>
          <FormGroup>
            <SwitchRow label="Ask to join" value={group.ask_to_join} disabled={busy} onChange={(on) => void run(() => setAskToJoin(id, on))} />
          </FormGroup>
          <Text style={styles.note}>
            {group.ask_to_join
              ? 'Anyone can ask from the page. You or an admin still say yes.'
              : 'The page says "Join by code only". People with the code or link can still ask, and anyone can still follow.'}
          </Text>
        </>
      ) : null}

      <SectionTitle>You</SectionTitle>
      <FormGroup>
        <SwitchRow
          label="Show this group on my profile"
          value={page.onProfile}
          // A discreet group is off everyone's profile already.
          disabled={busy || page.visibility === 'discreet'}
          onChange={(on) => void run(() => setGroupOnProfile(id, on))}
        />
      </FormGroup>
      <Text style={styles.note}>
        {page.visibility === 'discreet'
          ? "A discreet group never shows on anyone's profile. Your own stats still count it."
          : 'When this is off, people outside the group never see your results from here. Your own stats still count them, and members still see everything.'}
      </Text>
    </Screen>
  );
}

function SwitchRow({ label, value, disabled, onChange }: { label: string; value: boolean; disabled?: boolean; onChange(on: boolean): void }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Switch accessibilityLabel={label} value={value} disabled={disabled} onValueChange={onChange} trackColor={{ true: colors.accent, false: colors.border }} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, paddingVertical: space.sm },
  label: { color: colors.text, fontSize: 16, flexShrink: 1 },
  note: { color: colors.muted, fontSize: 13.5, lineHeight: 19 },
});
