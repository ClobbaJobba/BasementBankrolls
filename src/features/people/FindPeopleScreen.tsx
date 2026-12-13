import { router } from 'expo-router';
import { useState } from 'react';

import { searchUsers } from '../../api/people';
import { useAsync } from '../../lib/useAsync';
import { Card, Row } from '../../ui/Card';
import { Screen } from '../../ui/Screen';
import { TextField } from '../../ui/TextField';
import { Body } from '../../ui/Title';

/** Search by username, then open someone's profile to add them as a friend or follow them. */
export function FindPeopleScreen() {
  const [query, setQuery] = useState('');
  const results = useAsync(() => searchUsers(query), [query]);
  const searching = query.trim() !== '';

  return (
    <Screen scroll>
      <TextField
        label="Find people"
        placeholder="Search by username"
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
      />
      {searching && results.data && results.data.length === 0 ? <Body muted>Nobody found with that username.</Body> : null}
      {searching
        ? (results.data ?? []).map((p) => (
            <Card key={p.id} onPress={() => router.push(`/user/${p.id}`)} label={`Open ${p.displayName}`}>
              <Row left={p.displayName} sub={`@${p.username}`} />
            </Card>
          ))
        : null}
    </Screen>
  );
}
