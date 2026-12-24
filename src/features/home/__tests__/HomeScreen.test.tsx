import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { gameNight } from '../../nights/testNight';
import { cleanInviteCode } from '../../../api/groups';
import { testDebt } from '../../debts/testDebt';
import { addGroup, clockSince, HomeScreen, peopleCount } from '../HomeScreen';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (p: string) => mockPush(p) }, useFocusEffect: () => undefined }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/groupPage', () => ({ followGroup: jest.fn(() => Promise.resolve()) }));
jest.mock('../../../api/groupSearch', () => ({
  ...jest.requireActual('../../../api/groupSearch'),
  listSuggestedGroups: () =>
    Promise.resolve([
      {
        id: 's1', name: 'Chapter House', avatarPath: null, players: 14, followers: 86, following: false, isMember: false,
        friendsPlaying: 1, playingNames: ['Ryan'], friendsFollowing: 0, followingNames: [], friendsOfFriends: 0, viaName: null, latest: null,
      },
    ]),
}));
let mockLive: unknown = null;
let mockSession: unknown = null;
jest.mock('../../../api/sessions', () => ({
  ...jest.requireActual('../../../api/sessions'),
  getMyLiveSession: () => Promise.resolve(mockLive),
  loadSession: () => Promise.resolve(mockSession),
}));
let mockNights: unknown[] = [];
const mockAnswer = jest.fn((..._args: string[]) => Promise.resolve());
jest.mock('../../../api/nights', () => ({
  listGameNights: () => Promise.resolve(mockNights),
  answerGameNight: (...args: string[]) => mockAnswer(...args),
}));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'me' } }) }));
let mockDebts: unknown[] = [];
const mockAnswerDebt = jest.fn((..._args: unknown[]) => Promise.resolve());
jest.mock('../../../api/debts', () => ({
  listDebts: () => Promise.resolve(mockDebts),
  answerDebtPayment: (...args: unknown[]) => mockAnswerDebt(...args),
}));
let mockRequests: unknown[] = [];
const mockApprove = jest.fn((..._args: string[]) => Promise.resolve());
jest.mock('../../../api/stats', () => ({
  getMyResults: () =>
    Promise.resolve([
      { group_id: 'g1', is_personal: false, result_cents: 4500 },
      { group_id: 'g1', is_personal: false, result_cents: -1000 },
      { group_id: 'p', is_personal: true, result_cents: 9999 },
    ]),
}));
beforeEach(() => {
  mockLive = null;
  mockDebts = [];
  mockRequests = [];
  mockNights = [];
  mockSession = { session: { owner_id: 'sam', game_kind: 'poker_cash' }, players: [], gameData: {}, cohosts: [] };
  mockPush.mockClear();
});
jest.mock('../../../api/groups', () => ({
  ...jest.requireActual('../../../api/groups'),
  requestToJoin: jest.fn(),
  listMyJoinRequests: () => Promise.resolve(mockRequests),
  approveJoinRequest: (...args: string[]) => mockApprove(...args),
  listMyGroups: () =>
    Promise.resolve([
      { id: 'g1', name: 'Friday crew', currency: 'USD', myRole: 'owner', memberNames: ['Lucas', 'Sam', 'Jo'], hasLiveSession: false },
      { id: 'g2', name: 'Sunday game', currency: 'USD', myRole: 'member', memberNames: ['Lucas', 'Ana'], hasLiveSession: true },
    ]),
}));

test("each group shows your role, its people and your net there (no title under the top bar)", async () => {
  await render(<HomeScreen />);
  expect(screen.queryByText(/^Hi,/)).toBeNull();
  expect(await screen.findByText('3 people · Lucas, Sam, Jo')).toBeTruthy();
  expect(screen.getByText('Your groups · 2')).toBeTruthy();
  expect(screen.getByText('Owner')).toBeTruthy();
  expect(await screen.findByText('+$35.00')).toBeTruthy();
  expect(screen.getByText('No finished games yet')).toBeTruthy();
});

test('a live session gets a hero card with its clock', async () => {
  mockLive = { sessionId: 's1', groupId: 'g2', groupName: 'Sunday game', startedAt: new Date(Date.now() - 3_725_000).toISOString() };
  await render(<HomeScreen />);
  expect(await screen.findByText('1:02:05')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Back to the table' }));
  expect(mockPush).toHaveBeenCalledWith('/session/s1');
});

test('the + opens Add a group', () => {
  addGroup();
  expect(mockPush).toHaveBeenCalledWith('/group/new');
});

test('a group with a session going shows LIVE', async () => {
  await render(<HomeScreen />);
  expect(await screen.findByLabelText('Sunday game, live session now')).toBeTruthy();
  expect(screen.getByLabelText('Friday crew')).toBeTruthy();
  expect(screen.getAllByText('LIVE')).toHaveLength(1);
  expect(clockSince(new Date(0), new Date(59_000))).toBe('0:00:59');
});

test('people counts read naturally', () => {
  expect(peopleCount(1)).toBe('1 person');
  expect(peopleCount(4)).toBe('4 people');
});

test('invite codes ignore case, spaces and dashes, and must be 6 characters', () => {
  expect(cleanInviteCode(' k7q-m3p ')).toBe('K7QM3P');
  expect(cleanInviteCode('basementbankrolls://join/abc')).toBeNull();
  expect(cleanInviteCode('ABC')).toBeNull();
});

test('Needs you is hidden when nothing is waiting', async () => {
  await render(<HomeScreen />);
  await screen.findByText('Your groups · 2');
  expect(screen.queryByText(/Needs you/)).toBeNull();
});

test('Needs you lists join requests, approved right there', async () => {
  mockRequests = [{ userId: 'mo', username: 'mo', displayName: 'Mo', requestedAt: '', groupId: 'g1', groupName: 'Friday crew' }];
  await render(<HomeScreen />);
  expect(await screen.findByText('Needs you · 1')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Approve: Mo wants to join' }));
  await waitFor(() => expect(mockApprove).toHaveBeenCalledWith('g1', 'mo'));
});

test('the host sees how many numbers wait at their table; a player does not', async () => {
  mockLive = { sessionId: 's1', groupId: 'g2', groupName: 'Sunday game', startedAt: new Date().toISOString() };
  const player = (id: string, cash: number | null) => ({ id, user_id: id, display_name: id, cash_out_cents: cash, cash_out_approved: false });
  const data = {
    session: { owner_id: 'me', game_kind: 'poker_cash' },
    players: [player('me', null), player('ryan', null), player('ethan', 3000)],
    gameData: { poker_cash: { buyIns: [{ id: 'b1', player_id: 'ryan', amount_cents: 2000, approved: false }] } },
  };
  mockSession = data;
  const host = await render(<HomeScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: '2 numbers to approve, At the table in Sunday game' }));
  expect(mockPush).toHaveBeenCalledWith('/session/s1');
  await host.unmount();
  mockSession = { ...data, session: { ...data.session, owner_id: 'ryan' } };
  await render(<HomeScreen />);
  await screen.findByRole('button', { name: 'Back to the table' });
  expect(screen.queryByText(/to approve/)).toBeNull();
});

test('Games shows a debt that needs paying, and a payment to confirm', async () => {
  mockDebts = [
    testDebt({ debtorKey: 'me', debtorUser: 'me', debtorName: 'Me', mine: true, canClose: false }),
    testDebt({ id: 'd2', creditorKey: 'me', creditorUser: 'me', creditorName: 'Me', payments: [{ batch: 'b1', cents: 1500, method: 'cash', confirmed: false, at: '2026-12-12T00:00:00Z' }] }),
  ];
  await render(<HomeScreen />);
  expect(await screen.findByText('You owe Sam $40.00')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Confirm: Carol says they paid you $15.00' }));
  await waitFor(() => expect(mockAnswerDebt).toHaveBeenCalledWith('b1', true));
});

test('a game you have not answered asks under Needs you, and shows under Coming up', async () => {
  mockNights = [gameNight({ seats: 6, inCount: 5, myAnswer: null })];
  await render(<HomeScreen />);
  expect(await screen.findByText('Fri Jan 1: are you in?')).toBeTruthy();
  expect(screen.getByText('Friday crew · 1 seat left')).toBeTruthy();
  expect(screen.getByText('Coming up')).toBeTruthy();
  mockNights = [gameNight({ seats: 6, inCount: 6, myAnswer: 'in', myPlace: 6 })];
  await fireEvent.press(screen.getByRole('radio', { name: 'In' }));
  expect(mockAnswer).toHaveBeenCalledWith('n1', 'in');
  await waitFor(() => expect(screen.queryByText(/are you in/)).toBeNull());
  expect(screen.getByText('6 of 6 in')).toBeTruthy();
});

test('suggested groups sit under your own, each saying why, with See all opening Find', async () => {
  await render(<HomeScreen />);
  expect(await screen.findByText('Suggested groups')).toBeTruthy();
  expect(screen.getByText('Ryan plays here')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Follow, Chapter House' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'See all suggested groups' }));
  expect(mockPush).toHaveBeenCalledWith('/find');
});
