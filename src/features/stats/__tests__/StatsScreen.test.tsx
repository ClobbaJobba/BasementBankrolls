import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { listMyGroups } from '../../../api/groups';
import { listFriends } from '../../../api/people';
import { getBankrollSeries, getGroupBankrollSeries, getMyResults, getRivals } from '../../../api/stats';
import { captureImage, saveToPhotos, sendImage } from '../../../lib/shareImage';
import { StatsScreen } from '../StatsScreen';

jest.mock('expo-router', () => ({ useFocusEffect: () => undefined, router: { push: jest.fn() } }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { display_name: 'Lucas' } }) }));
jest.mock('../../../api/stats', () => ({
  ...jest.requireActual('../../../api/stats'),
  getMyResults: jest.fn(),
  getBankrollSeries: jest.fn(),
  getGroupBankrollSeries: jest.fn(),
  getRivals: jest.fn(),
}));
jest.mock('../../../api/groups', () => ({
  listMyGroups: jest.fn(),
  listGroupMembers: jest.fn(async () => [
    { userId: 'bob', role: 'member', joinedAt: '', username: 'bobby', displayName: 'Bob', avatarUrl: null },
  ]),
}));
jest.mock('../../../api/people', () => ({ listFriends: jest.fn() }));
jest.mock('../../../lib/shareImage', () => ({
  captureImage: jest.fn(async () => 'file:///tmp/graph.png'),
  saveToPhotos: jest.fn(async () => 'saved'),
  sendImage: jest.fn(async () => undefined),
  SHARE_IMAGE: { width: 1080, height: 1920 },
}));

const results = getMyResults as jest.Mock;
const series = getBankrollSeries as jest.Mock;
const friends = listFriends as jest.Mock;
const groupSeries = getGroupBankrollSeries as jest.Mock;
const myGroups = listMyGroups as jest.Mock;

const point = (p: Record<string, unknown>) => ({
  user_id: 'me',
  display_name: 'Lucas',
  is_me: true,
  session_id: 's1',
  ended_at: new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString(),
  group_id: 'g1',
  group_name: 'Friday',
  currency: 'USD',
  is_personal: false,
  result_cents: 2500,
  ...p,
});

beforeEach(() => {
  const r = (p: Record<string, unknown>) => ({
    session_id: 's1', group_id: 'g1', group_name: 'Friday', currency: 'USD', game_kind: 'poker_cash', is_personal: false,
    started_at: '2026-12-01T18:00:00Z', ended_at: '2026-12-01T22:00:00Z', result_cents: 2500, stake_cents: 10000, rebuys: 0, ...p,
  });
  results.mockReset().mockResolvedValue([
    r({ rebuys: 2 }),
    r({ session_id: 's2', game_kind: 'flips', result_cents: 400, stake_cents: 200, started_at: '2026-12-02T18:00:00Z', ended_at: '2026-12-02T18:00:00Z' }),
    r({ session_id: 's3', group_id: 'p1', group_name: 'Personal', is_personal: true, result_cents: -1000, rebuys: 1, started_at: '2026-12-03T18:00:00Z', ended_at: '2026-12-03T20:00:00Z' }),
  ]);
  series.mockReset().mockImplementation(async (ids: string[]) => [
    point({}),
    point({ session_id: 's2', group_id: 'g2', group_name: 'Sunday', result_cents: 500 }),
    point({ session_id: 's3', group_id: 'p1', group_name: 'Personal', is_personal: true, result_cents: -1000 }),
    ...(ids.includes('bob') ? [point({ user_id: 'bob', display_name: 'Bob', is_me: false, result_cents: -2500 })] : []),
  ]);
  friends.mockReset().mockResolvedValue([{ id: 'bob', username: 'bob', displayName: 'Bob' }]);
  myGroups.mockReset().mockResolvedValue([
    { id: 'g1', name: 'Friday' },
    { id: 'g2', name: 'Sunday' },
  ]);
  groupSeries.mockReset().mockResolvedValue([
    point({}),
    point({ user_id: 'bob', display_name: 'Bob', is_me: false, result_cents: -1500 }),
    point({ user_id: 'cy', display_name: 'Cy', is_me: false, result_cents: -1000 }),
  ]);
});


test('the time frame defaults to the past year, and Win / Loss shows your net', async () => {
  await render(<StatsScreen />);
  expect(await screen.findByText('+$19.00')).toBeTruthy();
  expect(screen.getByRole('radio', { name: 'Past year' }).props.accessibilityState.selected).toBe(true);
  expect(results.mock.calls[0][0].from).toBeTruthy();
});

test('picking another time frame reloads your results', async () => {
  await render(<StatsScreen />);
  await fireEvent.press(screen.getByRole('radio', { name: 'Past week' }));
  await waitFor(() => expect(results).toHaveBeenCalledTimes(2));
  const weekFrom = new Date(results.mock.calls[1][0].from).getTime();
  expect(Date.now() - weekFrom).toBeGreaterThan(6.9 * 24 * 3600 * 1000);
  expect(Date.now() - weekFrom).toBeLessThan(7.1 * 24 * 3600 * 1000);
});

test('custom shows from and to dates', async () => {
  await render(<StatsScreen />);
  await fireEvent.press(screen.getByRole('radio', { name: 'Custom' }));
  expect(screen.getByText('From')).toBeTruthy();
  expect(screen.getByText('To')).toBeTruthy();
});

test('Win / Loss filters by logs and game types', async () => {
  await render(<StatsScreen />);
  expect(await screen.findByText('+$19.00')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Logs: All logs' }));
  await fireEvent.press(screen.getByRole('checkbox', { name: 'Personal logs' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
  expect(screen.getByText('-$10.00')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Logs: Personal logs' }));
  await fireEvent.press(screen.getByRole('checkbox', { name: 'All logs' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
  // The game type is in the pinned header; picking one closes the menu.
  await fireEvent.press(screen.getByRole('button', { name: 'Game type: All game types' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Flips' }));
  expect(screen.getByText('+$4.00')).toBeTruthy();
});

test('Advanced stats start closed and open on a tap', async () => {
  await render(<StatsScreen />);
  await screen.findByText('+$19.00');
  expect(screen.queryByText('Win rate')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Advanced stats' }));
  expect(screen.getByText('Win rate')).toBeTruthy();
  expect(screen.getByText('67%')).toBeTruthy();
  expect(screen.getByText('2 sessions')).toBeTruthy(); // longest win streak
  // Longest loss streak sits right under it: the one personal log you lost.
  expect(screen.getByText('Longest loss streak')).toBeTruthy();
  expect(screen.getByText('1 session')).toBeTruthy();
  // $15 over 6 timed hours (the flip has no times).
  expect(screen.getByText('+$2.50/hr')).toBeTruthy();
  // Rebought in two sessions and came back in one; the most was two rebuys.
  expect(screen.getByText('Comeback rate')).toBeTruthy();
  expect(screen.getByText('50%')).toBeTruthy();
  expect(screen.getByText('2 rebuys')).toBeTruthy();
});

test('every advanced stat has an (i) that explains it', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await render(<StatsScreen />);
  await screen.findByText('+$19.00');
  await fireEvent.press(screen.getByRole('button', { name: 'Advanced stats' }));
  const labels = ['Average buy-in', 'Sessions played', 'Hourly rate', 'Win rate', 'Biggest win', 'Biggest loss',
    'Longest win streak', 'Longest loss streak', 'Comeback rate', 'Most rebuys in a session'];
  expect(screen.getAllByRole('button', { name: /^About / })).toHaveLength(labels.length);
  for (const label of labels) {
    await fireEvent.press(screen.getByRole('button', { name: `About ${label}` }));
    expect(alert).toHaveBeenLastCalledWith(label, expect.stringMatching(/\w/));
  }
  alert.mockRestore();
});

async function openGraphs() {
  await render(<StatsScreen />);
  await screen.findByText('+$19.00');
  await fireEvent.press(screen.getByRole('button', { name: 'Graphs' }));
  expect(await screen.findByText('You')).toBeTruthy();
}

test('the graph starts with just you over the time frame', async () => {
  await openGraphs();
  // Titled with your name, not "Bankroll".
  expect(screen.getByText('Lucas')).toBeTruthy();
  expect(screen.queryByText('Bankroll')).toBeNull();
  expect(screen.getByText(/Past year \(since .*\) · All game types/)).toBeTruthy();
  expect(series.mock.calls[0][0]).toEqual([]);
});

test('the header game type narrows Win / Loss, Advanced stats and the graph together', async () => {
  await openGraphs();
  await fireEvent.press(screen.getByRole('button', { name: 'Advanced stats' }));
  expect(screen.getByText('67%')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Game type: All game types' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Flips' }));
  await waitFor(() => expect(series).toHaveBeenLastCalledWith([], expect.anything(), 'flips'));
  expect(screen.getAllByText('+$4.00').length).toBeGreaterThan(0);
  expect(screen.queryByText('67%')).toBeNull();
  expect(screen.getByText(/· Flips$/)).toBeTruthy();
  // There's only one game type menu on the screen.
  expect(screen.getAllByRole('button', { name: /^Game type/ })).toHaveLength(1);
});

test('Friends asks which friends to compare with', async () => {
  await openGraphs();
  await fireEvent.press(screen.getByRole('button', { name: 'Contents: Personal' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Friends' }));
  // The Friends menu opens by itself the first time, showing each friend like the Account tab.
  expect(await screen.findByText('Pick up to 10.')).toBeTruthy();
  expect(screen.getByText('@bob')).toBeTruthy();
  await fireEvent.press(await screen.findByRole('checkbox', { name: 'Bob' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(series).toHaveBeenLastCalledWith(['bob'], expect.anything(), null));
  expect(screen.getByRole('button', { name: 'Friends: Bob' })).toBeTruthy();
  expect(screen.getByText('You vs Bob')).toBeTruthy();
});

test('a group puts everyone in it on the graph, and you can hide people', async () => {
  await openGraphs();
  await waitFor(() => expect(myGroups).toHaveBeenCalled());
  await fireEvent.press(screen.getByRole('button', { name: 'Contents: Personal' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Friday' }));
  await waitFor(() => expect(groupSeries).toHaveBeenCalledWith('g1', expect.anything(), null));
  expect(await screen.findByText('-$15.00')).toBeTruthy();
  await fireEvent.press(await screen.findByRole('button', { name: 'Players: Everyone' }));
  expect(await screen.findByText('@bobby')).toBeTruthy();
  await fireEvent.press(screen.getByRole('checkbox', { name: 'Bob' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
  expect(screen.queryByText('-$15.00')).toBeNull();
  expect(screen.getByRole('button', { name: 'Players: Cy' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Players: Cy' }));
  await fireEvent.press(screen.getByRole('checkbox', { name: 'Show everyone' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
  expect(screen.getByText('-$15.00')).toBeTruthy();
});

test('Send shares a full-size picture and Save puts it in Photos', async () => {
  await openGraphs();
  await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
  await waitFor(() => expect(sendImage).toHaveBeenCalledWith('file:///tmp/graph.png'));
  await fireEvent.press(screen.getByRole('button', { name: 'Save to Photos' }));
  await waitFor(() => expect(saveToPhotos).toHaveBeenCalledWith('file:///tmp/graph.png'));
  expect(captureImage).toHaveBeenCalledTimes(2);
  // A phone-screen-shaped 1080x1920 picture, not the small on-screen card.
  expect((captureImage as jest.Mock).mock.calls[0][1]).toEqual({ width: 1080, height: 1920 });
});

test('Rivals lists the people you played with, sorts them, and opens a rivalry with the same time frame', async () => {
  const { router } = jest.requireMock('expo-router');
  const rival = (p: Record<string, unknown>) => ({
    user_id: 'bob', display_name: 'Bob', username: 'bob', avatar_url: null, currency: 'USD', sessions: 6, wins: 4, losses: 2, ties: 0,
    my_net_cents: 3000, their_net_cents: -1000, best_margin_cents: 2000, worst_margin_cents: -500, last_played_at: '2026-12-10T00:00:00Z', ...p,
  });
  (getRivals as jest.Mock).mockReset().mockResolvedValue([
    rival({}),
    rival({ user_id: 'amy', display_name: 'Amy', sessions: 3, wins: 1, losses: 2, my_net_cents: -500, their_net_cents: 800 }),
  ]);
  await render(<StatsScreen />);
  expect(getRivals).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Rivals' }));
  expect(await screen.findByText('4–2 · 6 sessions')).toBeTruthy();
  expect(screen.getByText('You +$30.00')).toBeTruthy();
  expect((getRivals as jest.Mock).mock.calls[0][0].from).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', { name: 'Beat you' }));
  expect(screen.queryByText('Bob')).toBeNull();
  expect(screen.getByText('Amy')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Rivalry with Amy' }));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/rival/[id]', params: { id: 'amy', period: 'year' } });
});
