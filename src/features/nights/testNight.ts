import type { GameNight } from '../../api/nights';

/** A game night for tests: Friday, January 1, 2100 at 8 PM, in the phone's time zone. */
export function gameNight(changes: Partial<GameNight> = {}): GameNight {
  return {
    id: 'n1',
    groupId: 'g1',
    groupName: 'Friday crew',
    currency: 'USD',
    hostId: 'sam',
    hostName: 'Sam',
    startsAt: new Date(2100, 0, 1, 20).toISOString(),
    place: "Sam's place",
    address: null,
    seats: null,
    gameKind: 'poker_cash',
    settings: { variant: 'NLH', smallBlindCents: 10, bigBlindCents: 20 },
    presetId: null,
    presetName: null,
    moneyMode: 'bank',
    note: null,
    status: 'scheduled',
    sessionId: null,
    inCount: 1,
    myAnswer: 'in',
    myPlace: 1,
    canManage: false,
    ...changes,
  };
}
