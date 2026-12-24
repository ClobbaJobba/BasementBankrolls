import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { listDebts, listMyCreditLimits, setCreditLimit, type PersonRef } from '../../api/debts';
import { getGroup, listGroupMembers } from '../../api/groups';
import { listMyGuests } from '../../api/guests';
import { toApiError } from '../../api/rpc';
import { useAuth } from '../../lib/auth';
import { formatMoney } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { Avatar } from '../../ui/Avatar';
import { Card, SectionTitle } from '../../ui/Card';
import { FormGroup } from '../../ui/FormGroup';
import { promptMoney } from '../../ui/promptMoney';
import { ScoreBoard } from '../../ui/ScoreBoard';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { colors, space } from '../../ui/theme';
import { Body } from '../../ui/Title';
import { debtErrorText, groupTabs, shortDate, type Tab } from './tabs';

/** Where one tab's page is. */
export function tabHref(tab: Pick<Tab, 'groupId' | 'debtorKey' | 'creditorKey'>): Href {
  return `/group/${tab.groupId}/debt?debtor=${encodeURIComponent(tab.debtorKey)}&creditor=${encodeURIComponent(tab.creditorKey)}` as Href;
}

/** Asks for the most someone may owe you, and saves it. True once saved. */
export async function askCreditLimit(groupId: string, person: PersonRef, name: string, current: number): Promise<boolean> {
  const cents = await promptMoney(`Credit limit for ${name}`, 'The most they can owe you at once, counting past games. Enter 0 for no credit.', current);
  if (cents === null) return false;
  try {
    await setCreditLimit(groupId, person, cents);
    return true;
  } catch (e) {
    Alert.alert("Couldn't save that", debtErrorText(toApiError(e).code));
    return false;
  }
}

/**
 * Debts (route /group/<id>/debts), the same page for everyone: what people owe you from
 * games you hosted or won, what you owe, and how much credit you give each person. You only
 * ever see tabs you're part of.
 */
export function DebtsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const myId = profile?.id;
  const state = useAsync(async () => {
    const [group, members, guests, debts, limits] = await Promise.all([
      getGroup(id),
      listGroupMembers(id),
      listMyGuests().catch(() => []),
      listDebts(id),
      myId ? listMyCreditLimits(id, myId) : {},
    ]);
    return { group, members, guests: guests.filter((g) => g.groupId === id), tabs: groupTabs(debts), limits: limits as Record<string, number> };
  }, [id, myId]);

  useFocusEffect(
    useCallback(() => {
      void state.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) return <ErrorView onRetry={state.reload} />;
  const { group, members, guests, tabs, limits } = state.data;
  const money = (c: number) => formatMoney(c, group.currency);

  const open = tabs.filter((t) => t.leftCents > 0);
  const toMe = open.filter((t) => t.creditorUser === myId);
  const mine = open.filter((t) => t.mine);
  const others = open.filter((t) => t.creditorUser !== myId && !t.mine);
  const settled = tabs.filter((t) => t.leftCents === 0);
  const total = toMe.reduce((n, t) => n + t.leftCents, 0);
  const oldest = toMe.map((t) => t.since ?? '').filter(Boolean).sort()[0];

  const people: { key: string; name: string; ref: PersonRef }[] = [
    ...members.filter((m) => m.userId !== myId).map((m) => ({ key: m.userId, name: m.displayName, ref: { userId: m.userId } })),
    ...guests.map((g) => ({ key: g.id, name: `${g.displayName} (guest)`, ref: { guestId: g.id } })),
  ];
  const creditLine = (key: string | null, used: number) => {
    const limit = (key && limits[key]) || 0;
    if (limit === 0) return 'No credit';
    return used > limit ? `${money(used - limit)} over their ${money(limit)} limit` : `${money(limit - used)} of ${money(limit)} credit left`;
  };
  const changeLimit = async (p: (typeof people)[number]) => {
    if (await askCreditLimit(id, p.ref, p.name, limits[p.key] ?? 0)) await state.reload();
  };

  return (
    <Screen scroll>
      <Card>
        <ScoreBoard
          rows={[
            { label: "You're owed", value: money(total), tone: 'gold' },
            ...(toMe.length > 0 ? [{ label: 'From', value: `${toMe.length} ${toMe.length === 1 ? 'person' : 'people'}` }] : []),
            ...(oldest ? [{ label: 'Oldest', value: shortDate(oldest) }] : []),
            { label: 'You owe', value: money(mine.reduce((n, t) => n + t.leftCents, 0)) },
          ]}
        />
        <Body muted>What’s left unpaid when a game ends goes here and stays until it’s paid. It never changes anyone’s results.</Body>
      </Card>

      {toMe.length > 0 ? (
        <TabList title="Owed to you" tabs={toMe} name={(t) => t.debtorName} detail={(t) => [creditLine(t.debtorId, t.bankLeftCents), t.since ? `since ${shortDate(t.since)}` : null]} />
      ) : null}
      {mine.length > 0 ? <TabList title="You owe" tabs={mine} name={(t) => t.creditorName} detail={(t) => [t.since ? `Since ${shortDate(t.since)}` : null]} /> : null}
      {others.length > 0 ? (
        <TabList title="From games you ran" tabs={others} name={(t) => `${t.debtorName} owes ${t.creditorName}`} detail={(t) => [t.since ? `Since ${shortDate(t.since)}` : null]} />
      ) : null}

      <SectionTitle>Credit at your games</SectionTitle>
      <Body muted>When you host and accept Owes it, this is the most each person can owe you, past games included. Only you and they see it.</Body>
      <FormGroup>
        {people.map((p) => {
          const used = toMe.find((t) => t.debtorId === p.key)?.bankLeftCents ?? 0;
          const line = creditLine(p.key, used);
          return (
            <Pressable
              key={p.key}
              accessibilityRole="button"
              accessibilityLabel={`Credit limit for ${p.name}, ${line}`}
              onPress={() => void changeLimit(p)}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <View style={styles.flex}>
                <Text style={styles.title}>{p.name}</Text>
                <Text style={styles.detail}>{line}</Text>
              </View>
              <Text style={styles.link}>{limits[p.key] ? 'Change' : 'Give credit'}</Text>
            </Pressable>
          );
        })}
      </FormGroup>

      {settled.length > 0 ? (
        <TabList title="Settled" tabs={settled} name={(t) => (t.mine ? `You and ${t.creditorName}` : t.debtorName)} detail={() => ['All paid']} />
      ) : null}
    </Screen>
  );
}

function TabList({ title, tabs, name, detail }: { title: string; tabs: Tab[]; name(t: Tab): string; detail(t: Tab): (string | null)[] }) {
  return (
    <>
      <SectionTitle>{title}</SectionTitle>
      <FormGroup>
        {tabs.map((t) => {
          const amount = formatMoney(t.leftCents, t.currency);
          return (
            <Pressable
              key={t.key}
              accessibilityRole="button"
              accessibilityLabel={`${name(t)}, ${amount}`}
              onPress={() => router.push(tabHref(t))}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <Avatar name={t.mine ? t.creditorName : t.debtorName} size={36} />
              <View style={styles.flex}>
                <Text style={styles.title}>{name(t)}</Text>
                <Text style={styles.detail}>{detail(t).filter(Boolean).join(' · ')}</Text>
                {t.pendingCents > 0 ? <Text style={styles.gold}>{`${formatMoney(t.pendingCents, t.currency)} marked paid, waiting for a yes`}</Text> : null}
              </View>
              {t.leftCents > 0 ? <Text style={styles.amount}>{amount}</Text> : null}
              <Text style={styles.chevron}>›</Text>
            </Pressable>
          );
        })}
      </FormGroup>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 2, paddingVertical: space.sm + 2 },
  pressed: { opacity: 0.6 },
  flex: { flex: 1, gap: 2 },
  title: { color: colors.text, fontSize: 16, fontWeight: '600' },
  detail: { color: colors.muted, fontSize: 13.5 },
  gold: { color: colors.accent, fontSize: 13.5 },
  amount: { color: colors.text, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  link: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  chevron: { color: colors.muted, fontSize: 22 },
});
