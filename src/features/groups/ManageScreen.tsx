import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { listGuestClaims } from '../../api/claims';
import { getGroup, listGroupMembers, listJoinRequests } from '../../api/groups';
import { listSeasons, type GroupVisibility } from '../../api/groupPage';
import { listGameNights } from '../../api/nights';
import { useAuth } from '../../lib/auth';
import { useAsync } from '../../lib/useAsync';
import { SectionTitle } from '../../ui/Card';
import { FormGroup } from '../../ui/FormGroup';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { colors, space } from '../../ui/theme';
import { Body } from '../../ui/Title';
import { nightDate } from '../nights/nightText';
import { visibilityName } from './GroupPrivacyScreen';
import { currentSeason, seasonLine } from './seasons';

/**
 * Manage (route /group/<id>/manage): everything an owner or admin runs a group with, in one
 * place. Each row opens its own page; what's waiting shows in gold.
 */
export function ManageScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const state = useAsync(async () => {
    const [group, members, requests, claims, nights, seasons] = await Promise.all([
      getGroup(id),
      listGroupMembers(id),
      listJoinRequests(id),
      listGuestClaims(id).catch(() => []),
      listGameNights(id).catch(() => []),
      listSeasons(id).catch(() => []),
    ]);
    return { group, members, requests, claims, nights, seasons };
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void state.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (state.loading && !state.data) return <Loading />;
  if (!state.data) return <ErrorView onRetry={state.reload} />;
  const { group, members, requests, claims, nights, seasons } = state.data;
  const season = currentSeason(seasons, new Date());
  const visibility = group.visibility as GroupVisibility;
  const role = members.find((m) => m.userId === profile?.id)?.role;
  if (role !== 'owner' && role !== 'admin') {
    return (
      <Screen>
        <Body muted>Only the owner and admins can manage this group.</Body>
      </Screen>
    );
  }
  const admins = members.filter((m) => m.role === 'admin').length;
  const open = (page: string) => () => router.push(`/group/${id}/${page}` as Href);

  return (
    <Screen scroll>
      <SectionTitle>People</SectionTitle>
      <FormGroup>
        <ManageRow
          title="Requests to join"
          detail={requests.length === 0 ? 'No one waiting' : `${requests.map((r) => r.displayName || r.username).join(', ')} waiting`}
          count={requests.length}
          onPress={open('invite')}
        />
        <ManageRow
          title="Members and guests"
          detail={`${members.length} ${members.length === 1 ? 'person' : 'people'} · ${admins} ${admins === 1 ? 'admin' : 'admins'}`}
          onPress={open('members')}
        />
        {claims.length > 0 ? (
          <ManageRow
            title="Guests who joined"
            detail={claims.map((c) => `${c.userName} says they were ${c.guestName}`).join(', ')}
            count={claims.length}
            onPress={open('members?tab=guests')}
          />
        ) : null}
        <ManageRow title="Invite people" detail={`Code ${group.invite_token}`} onPress={open('invite')} />
      </FormGroup>

      <SectionTitle>Games</SectionTitle>
      <FormGroup>
        <ManageRow title="Game nights" detail={nights[0] ? `Next: ${nightDate(nights[0].startsAt)}` : 'Nothing scheduled'} onPress={open('nights')} />
        <ManageRow title="Presets and chips" detail="Ready-made stakes and chip stacks" onPress={open('presets')} />
        <ManageRow
          title="Who can start a game"
          detail={group.session_starters === 'admins' ? 'Owner and admins' : 'Any member'}
          onPress={open('settings')}
        />
        <ManageRow title="Debts and credit" detail="Who owes you, and how much credit you give" onPress={open('debts')} />
      </FormGroup>

      <SectionTitle>Group</SectionTitle>
      <FormGroup>
        <ManageRow
          title="Seasons"
          detail={season ? `${season.name} · ${seasonLine(season, new Date())}` : seasons.length > 0 ? 'None on now' : 'Standings for any dates you pick'}
          onPress={open('seasons')}
        />
        <ManageRow
          title="Who can see this group"
          detail={visibility === 'public' ? `Public · ${group.ask_to_join ? 'anyone can ask to join' : 'join by code only'}` : visibilityName[visibility]}
          onPress={open('privacy')}
        />
        <ManageRow title="Group settings" detail="Name, picture, house rules, tiers and admins" onPress={open('settings')} />
      </FormGroup>
    </Screen>
  );
}

function ManageRow({ title, detail, count = 0, onPress }: { title: string; detail: string; count?: number; onPress(): void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${detail}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.names}>
        <Text style={styles.title}>{title}</Text>
        <Text style={[styles.detail, count > 0 && styles.gold]} numberOfLines={1}>
          {detail}
        </Text>
      </View>
      {count > 0 ? <Text style={styles.count}>{count}</Text> : null}
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm + 4 },
  pressed: { opacity: 0.6 },
  names: { flex: 1, gap: 2 },
  title: { color: colors.text, fontSize: 16, fontWeight: '600' },
  detail: { color: colors.muted, fontSize: 13.5 },
  gold: { color: colors.accent },
  count: { color: colors.accent, fontSize: 15, fontWeight: '800' },
  chevron: { color: colors.muted, fontSize: 22 },
});
