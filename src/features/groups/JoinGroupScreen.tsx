import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { requestToJoin } from '../../api/groups';
import { toApiError } from '../../api/rpc';
import { Button } from '../../ui/Button';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { Body, Title } from '../../ui/Title';
import { groupErrorText } from './messages';

/**
 * Opened by an invite link (basementbankrolls://join/<token>). Sends a join request that
 * an owner or admin approves; if you're already in, it just opens the group.
 */
export function JoinGroupScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const [error, setError] = useState<string | null>(null);
  const [requested, setRequested] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    requestToJoin(token)
      .then((r) => {
        if (!active) return;
        if (r.status === 'member') router.replace(`/group/${r.groupId}`);
        else setRequested(r.groupName);
      })
      .catch((e) => active && setError(groupErrorText(toApiError(e).code)));
    return () => {
      active = false;
    };
  }, [token]);

  if (error) return <Screen><ErrorView message={error} onRetry={() => router.replace('/')} /></Screen>;
  if (!requested) return <Screen><Loading /></Screen>;
  return (
    <Screen>
      <Title>Request sent</Title>
      <Body>{`You've asked to join ${requested}. You'll see it on Home once an owner or admin approves.`}</Body>
      <Button title="Back to Home" onPress={() => router.replace('/')} />
    </Screen>
  );
}
