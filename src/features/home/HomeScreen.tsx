import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

import { listMyGroups } from '../../api/groups';
import { useAuth } from '../../lib/auth';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Card, Row, SectionTitle } from '../../ui/Card';
import { Screen } from '../../ui/Screen';
import { Body, Title } from '../../ui/Title';

export function HomeScreen() {
  const { profile } = useAuth();
  const groups = useAsync(listMyGroups, []);

  useFocusEffect(
    useCallback(() => {
      void groups.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  return (
    <Screen scroll>
      <Title>{`Hi, ${profile?.display_name ?? 'there'}`}</Title>
      <SectionTitle>Your groups</SectionTitle>
      {groups.data && groups.data.length === 0 ? (
        <Body muted>No groups yet. Create one, or open an invite link from a friend.</Body>
      ) : null}
      {(groups.data ?? []).map((g) => (
        <Card key={g.id} onPress={() => router.push(`/group/${g.id}`)} label={g.name}>
          <Row left={g.name} sub={g.currency} />
        </Card>
      ))}
      <Button title="New group" variant="secondary" onPress={() => router.push('/group/new')} />
    </Screen>
  );
}
