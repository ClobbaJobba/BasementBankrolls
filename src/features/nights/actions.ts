import { router } from 'expo-router';
import { ActionSheetIOS, Alert } from 'react-native';

import { answerGameNight, releaseNightSeat, startGameNight, type GameNight, type NightAnswer } from '../../api/nights';
import { toApiError } from '../../api/rpc';
import { nightDate, nightErrorText } from './nightText';

/** Saves your answer. Shows what went wrong and returns false if it couldn't. */
export async function answerNight(nightId: string, answer: NightAnswer): Promise<boolean> {
  try {
    await answerGameNight(nightId, answer);
    return true;
  } catch (e) {
    Alert.alert("Couldn't save your answer", nightErrorText(toApiError(e).code));
    return false;
  }
}

/** Asks before dropping out when it would also give up your guests' seats. Resolves to whether to go ahead. */
export function confirmDropOut(guestNames: string[]): Promise<boolean> {
  const one = guestNames.length === 1;
  return new Promise((resolve) => {
    Alert.alert('Give up your seat?', `You're bringing ${guestNames.join(' and ')}. ${one ? 'Their seat goes' : 'Their seats go'} too.`, [
      { text: 'Stay in', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Give up seats', style: 'destructive', onPress: () => resolve(true) },
    ]);
  });
}

/** A guest's ••• on the night's page: let their seat go. */
export function showGuestMenu(nightId: string, guest: { id: string; name: string }, onDone: () => unknown): void {
  ActionSheetIOS.showActionSheetWithOptions(
    { title: guest.name, options: ['Let the seat go', 'Cancel'], cancelButtonIndex: 1, destructiveButtonIndex: 0 },
    (i) => {
      if (i !== 0) return;
      releaseNightSeat(nightId, guest.id).then(onDone, (e: unknown) => Alert.alert("Couldn't let the seat go", nightErrorText(toApiError(e).code)));
    },
  );
}

/** Starts the night's game and opens it. More than 12 hours early it asks first, since it can't be un-started. */
export function startNight(night: Pick<GameNight, 'id' | 'startsAt'>, setBusy: (busy: boolean) => void, replace = false): void {
  const go = async () => {
    setBusy(true);
    try {
      const session = await startGameNight(night.id);
      if (replace) router.replace(`/session/${session.id}`);
      else router.push(`/session/${session.id}`);
    } catch (e) {
      Alert.alert("Couldn't start the game", nightErrorText(toApiError(e).code));
    } finally {
      setBusy(false);
    }
  };
  if (new Date(night.startsAt).getTime() - Date.now() > 12 * 3_600_000) {
    Alert.alert('Start it now?', `This game is set for ${nightDate(night.startsAt)}. Everyone who's in will be seated now.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Start now', onPress: () => void go() },
    ]);
  } else {
    void go();
  }
}
