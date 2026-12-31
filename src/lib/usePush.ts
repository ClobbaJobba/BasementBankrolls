import * as Notifications from 'expo-notifications';
import { router, usePathname, type Href } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { pushUrl, registerPush } from './push';

/**
 * Notifications for the whole app, from the root layout. Once you're signed in and set up
 * (`ready`), keeps this phone registered, and opens the right page when one is tapped. One that
 * arrives while you're already on its page stays quiet.
 */
export function usePush(ready: boolean) {
  const pathname = usePathname();
  const here = useRef(pathname);
  useEffect(() => {
    here.current = pathname;
  }, [pathname]);

  useEffect(() => {
    Notifications.setNotificationHandler({
      handleNotification: async (n) => {
        const show = pushUrl(n) !== here.current;
        return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
      },
    });
  }, []);

  useEffect(() => {
    if (!ready) return;
    void registerPush();
    // Again on coming back: they may have just allowed them in iPhone Settings, or got their signal back.
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void registerPush();
    });
    return () => sub.remove();
  }, [ready]);

  const tapped = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!ready || !tapped) return;
    const url = pushUrl(tapped.notification);
    Notifications.clearLastNotificationResponse();
    if (url && url !== here.current) router.push(url as Href);
  }, [ready, tapped]);
}
