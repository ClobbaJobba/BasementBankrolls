import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';

import { Loading } from '../../ui/StateViews';

/**
 * Where a join link opens the app (route /join/<code>). It puts the Games tab underneath and
 * opens Add a group on Join with the code filled in, so there's somewhere to go back to.
 * Nothing is sent until you tap Join.
 */
export function JoinLinkScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  useEffect(() => {
    router.replace('/');
    router.push({ pathname: '/group/new', params: { code } });
  }, [code]);
  return <Loading />;
}
