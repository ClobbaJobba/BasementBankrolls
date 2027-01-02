import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ActionSheetIOS, Alert } from 'react-native';

import type { GameNight, NightPerson } from '../../../api/nights';
import { NightScreen } from '../NightScreen';
import { gameNight } from '../testNight';

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (p: string) => mockPush(p), replace: (p: string) => mockReplace(p), back: () => mockBack() },
  useFocusEffect: () => undefined,
  useLocalSearchParams: () => ({ id: 'n1' }),
  Stack: { Screen: ({ options }: { options: { headerRight?: () => unknown } }) => options.headerRight?.() ?? null },
}));
jest.mock('../../../lib/supabase', () => {
  const channel = { on: () => channel, subscribe: () => channel };
  return { supabase: { channel: () => channel, removeChannel: () => Promise.resolve() } };
});
jest.mock('../../../api/groups', () => ({ getGroup: () => Promise.resolve({ id: 'g1', avatar_url: null, invite_token: 'ABC' }) }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'me' } }) }));
let mockNight: GameNight | null = null;
let mockPeople: NightPerson[] = [];
const mockCancel = jest.fn((_id: string) => Promise.resolve());
const mockStart = jest.fn((_id: string) => Promise.resolve({ id: 's1' }));
const mockHold = jest.fn((_id: string, _guest: string) => Promise.resolve());
const mockRelease = jest.fn((_id: string, _guest: string) => Promise.resolve());
const mockAnswer = jest.fn((_id: string, _answer: string) => Promise.resolve());
jest.mock('../../../api/nights', () => ({
  getGameNight: () => Promise.resolve(mockNight),
  listNightPeople: () => Promise.resolve(mockPeople),
  cancelGameNight: (id: string) => mockCancel(id),
  startGameNight: (id: string) => mockStart(id),
  holdNightSeat: (id: string, guest: string) => mockHold(id, guest),
  releaseNightSeat: (id: string, guest: string) => mockRelease(id, guest),
  answerGameNight: (id: string, answer: string) => mockAnswer(id, answer),
}));
jest.mock('../../../api/guests', () => ({
  ...jest.requireActual('../../../api/guests'),
  listMyGuests: () =>
    Promise.resolve(['Mike', 'Jess'].map((name) => ({ id: name, groupId: 'g1', groupName: 'Friday crew', currency: 'USD', displayName: name, sessionsPlayed: 2, resultCents: 500 }))),
}));

const person = (name: string, p: Partial<NightPerson>): NightPerson => ({ userId: name, username: name, displayName: name, avatarUrl: null, answer: null, place: null, seated: false, guestId: null, heldBy: null, heldByName: null, ...p });
const guest = (name: string, heldBy: string, p: Partial<NightPerson> = {}) =>
  person(name, { userId: null, username: null, answer: 'in', seated: true, guestId: name, heldBy, heldByName: heldBy, ...p });

beforeEach(() => {
  jest.clearAllMocks();
  mockPeople = [person('Sam', { answer: 'in', place: 1, seated: true }), person('Mo', { answer: 'in', place: 3 }), person('Ethan', {})];
});

test('a player on the waitlist sees their place, and no address or host tools', async () => {
  mockNight = gameNight({ seats: 2, inCount: 3, myAnswer: 'in', myPlace: 3 });
  await render(<NightScreen />);
  expect(await screen.findByText('Fri Jan 1 · 8:00 PM')).toBeTruthy();
  expect(screen.getByText('2 of 2 in')).toBeTruthy();
  expect(screen.getByText("Shows once you're in")).toBeTruthy();
  expect(screen.getByText('Waitlist, number 1. You move up when someone drops out.')).toBeTruthy();
  expect(screen.getByText('Waitlist 1')).toBeTruthy();
  expect(screen.getByText('No answer')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Start the game' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Game options' })).toBeNull();
});

test('the host sees the address, and starting early asks first', async () => {
  mockNight = gameNight({ hostId: 'me', canManage: true, address: '12 Elm St', inCount: 5 });
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await render(<NightScreen />);
  expect(await screen.findByText('12 Elm St')).toBeTruthy();
  expect(screen.getByText('5 in')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Start the game' }));
  expect(mockStart).not.toHaveBeenCalled();
  const start = (alert.mock.calls[0][2] as { text: string; onPress?: () => void }[]).find((b) => b.text === 'Start now');
  await act(async () => start?.onPress?.());
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/session/s1'));
  alert.mockRestore();
});

test('the host can change it or call it off; an admin only calls it off', async () => {
  const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(() => undefined);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockNight = gameNight({ hostId: 'me', canManage: true });
  const host = await render(<NightScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Game options' }));
  expect(sheet.mock.calls[0][0].options).toEqual(['Change this game', 'Call it off', 'Cancel']);
  sheet.mock.calls[0][1](0);
  expect(mockPush).toHaveBeenCalledWith('/night/n1/edit');
  await host.unmount();

  mockNight = gameNight({ canManage: true });
  await render(<NightScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Game options' }));
  expect(sheet.mock.calls[1][0].options).toEqual(['Call it off', 'Cancel']);
  sheet.mock.calls[1][1](0);
  const off = (alert.mock.calls[0][2] as { text: string; onPress?: () => void }[]).find((b) => b.text === 'Call it off');
  await act(async () => off?.onPress?.());
  expect(mockCancel).toHaveBeenCalledWith('n1');
  expect(mockBack).toHaveBeenCalled();
  sheet.mockRestore();
  alert.mockRestore();
});

test('once it starts the page leads to the session', async () => {
  mockNight = gameNight({ status: 'started', sessionId: 's4', canManage: true });
  await render(<NightScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Open the session' }));
  expect(mockPush).toHaveBeenCalledWith('/session/s4');
  expect(screen.queryByRole('radio', { name: 'In' })).toBeNull();
});

test('a night that is gone says so', async () => {
  mockNight = null;
  await render(<NightScreen />);
  expect(await screen.findByText(/isn’t here any more/)).toBeTruthy();
});

test('a player who is in holds a seat for a guest', async () => {
  mockPeople = [person('Me', { userId: 'me', answer: 'in', place: 1, seated: true }), guest('Mike', 'Sam', { place: 2 })];
  mockNight = gameNight({ seats: 8, inCount: 2 });
  await render(<NightScreen />);
  expect(await screen.findByText('Held by Sam')).toBeTruthy();
  expect(screen.queryByRole('button', { name: "Mike's seat" })).toBeNull(); // Sam's guest, not mine
  await fireEvent.press(screen.getByRole('button', { name: 'Hold a seat for a guest' }));
  expect(await screen.findByText('Coming')).toBeTruthy();
  expect(screen.getByText(/They count toward the 8 seats/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Hold a seat for Mike' })).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Hold a seat for Jess' }));
  await waitFor(() => expect(mockHold).toHaveBeenCalledWith('n1', 'Jess'));
  await waitFor(() => expect(screen.queryByText('Coming')).toBeNull());
});

test('only people who are in, or run the night, can hold a seat', async () => {
  mockNight = gameNight({ myAnswer: 'maybe', myPlace: null });
  const player = await render(<NightScreen />);
  await screen.findByText('No answer');
  expect(screen.queryByRole('button', { name: 'Hold a seat for a guest' })).toBeNull();
  await player.unmount();
  mockNight = gameNight({ myAnswer: null, myPlace: null, canManage: true });
  await render(<NightScreen />);
  expect(await screen.findByRole('button', { name: 'Hold a seat for a guest' })).toBeTruthy();
});

test('you let your own guest go, and whoever runs the night can let anyone\'s go', async () => {
  const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(() => undefined);
  mockPeople = [guest('Mike', 'me'), guest('Jess', 'Sam')];
  mockNight = gameNight({ canManage: true });
  await render(<NightScreen />);
  expect(await screen.findByText('Held by you')).toBeTruthy();
  expect(screen.getByRole('button', { name: "Jess's seat" })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: "Mike's seat" }));
  await act(async () => sheet.mock.calls[0][1](0));
  expect(mockRelease).toHaveBeenCalledWith('n1', 'Mike');
  sheet.mockRestore();
});

test('dropping out asks first when you are bringing a guest', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const press = (text: string) => (alert.mock.calls.at(-1)![2] as { text: string; onPress?: () => void }[]).find((b) => b.text === text)?.onPress?.();
  mockPeople = [guest('Mike', 'me')];
  mockNight = gameNight();
  await render(<NightScreen />);
  await fireEvent.press(await screen.findByRole('radio', { name: 'Out' }));
  expect(alert.mock.calls[0][1]).toBe("You're bringing Mike. Their seat goes too.");
  await act(async () => press('Stay in'));
  expect(mockAnswer).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('radio', { name: 'Out' }));
  await act(async () => press('Give up seats'));
  expect(mockAnswer).toHaveBeenCalledWith('n1', 'out');
  alert.mockRestore();
});
