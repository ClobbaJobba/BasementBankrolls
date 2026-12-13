import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { joinGroup } from '../../api/groups';
import { toApiError } from '../../api/rpc';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { groupErrorText } from './messages';

/** Opened by an invite link (basementbankrolls://join/<token>): joins the group, then opens it. */
export function JoinGroupScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    joinGroup(token)
      .then((group) => active && router.replace(`/group/${group.id}`))
      .catch((e) => active && setError(groupErrorText(toApiError(e).code)));
    return () => {
      active = false;
    };
  }, [token]);

  return <Screen>{error ? <ErrorView message={error} onRetry={() => router.replace('/')} /> : <Loading />}</Screen>;
}
