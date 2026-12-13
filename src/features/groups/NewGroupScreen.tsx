import { router } from 'expo-router';
import { useState } from 'react';

import { createGroup } from '../../api/groups';
import { toApiError } from '../../api/rpc';
import { COMMON_CURRENCIES, DEFAULT_CURRENCY } from '../../lib/currencies';
import { Button } from '../../ui/Button';
import { Chips } from '../../ui/Chips';
import { Screen } from '../../ui/Screen';
import { TextField } from '../../ui/TextField';
import { Title } from '../../ui/Title';
import { groupErrorText } from './messages';

export function NewGroupScreen() {
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState<string>(DEFAULT_CURRENCY);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!name.trim()) {
      setError(groupErrorText('invalid_group_name'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const group = await createGroup(name.trim(), currency);
      router.replace(`/group/${group.id}`);
    } catch (e) {
      setError(groupErrorText(toApiError(e).code));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen scroll>
      <Title>New group</Title>
      <TextField
        label="Group name"
        value={name}
        onChangeText={(t) => {
          setName(t);
          setError(null);
        }}
        placeholder="e.g. Friday Night Poker"
        maxLength={60}
        error={error}
      />
      <Chips label="Currency" options={COMMON_CURRENCIES} value={currency as (typeof COMMON_CURRENCIES)[number]} onChange={setCurrency} />
      <Button title="Create group" onPress={submit} busy={busy} />
    </Screen>
  );
}
