import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ActionSheetIOS, Alert } from 'react-native';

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
  SQUARE_IMAGE: { width: 1080, height: 1080 },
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
  (captureImage as jest.Mock).mockClear();
  (sendImage as jest.Mock).mockClear();
  (saveToPhotos as jest.Mock).mockClear();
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


test('the time frame defaults to All, and Overview shows a feed-style card with your net and scoreboard', async () => {
  await render(<StatsScreen />);
  expect(await screen.findByText('+$19.00')).toBeTruthy();
  expect(screen.queryByLabelText('Loading')).toBeNull();
  expect(screen.getByRole('radio', { name: 'All time' }).props.accessibilityState.selected).toBe(true);
  expect(results.mock.calls[0][0]).toEqual({});
  expect(screen.getByRole('tab', { name: 'Overview' }).props.accessibilityState.selected).toBe(true);
  // Your name with the time frame on a gold badge, like a feed post.
  expect(screen.getByText('Lucas')).toBeTruthy();
  expect(screen.getByText('All time')).toBeTruthy();
  expect(screen.getByText('All game types · All logs')).toBeTruthy();
  expect(screen.getByText('Sessions')).toBeTruthy();
  expect(screen.getByText('3')).toBeTruthy();
  expect(screen.getByText('67%')).toBeTruthy();
  expect(screen.getByText('+$2.50/hr')).toBeTruthy();
  expect(screen.getByText('Best night')).toBeTruthy();
  expect(screen.getByText('+$25.00')).toBeTruthy();
});

test('placeholder shapes show until your results come back', async () => {
  let finish: (rows: unknown[]) => void = () => undefined;
  results.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
  await render(<StatsScreen />);
  expect(screen.getByLabelText('Loading')).toBeTruthy();
  finish([]);
  expect(await screen.findByText('Log a few more to unlock trends')).toBeTruthy();
  expect(screen.queryByLabelText('Loading')).toBeNull();
});

test('under 3 sessions the card asks you to log more; with none it says so on its own', async () => {
  const { router } = jest.requireMock('expo-router');
  await render(<StatsScreen />);
  await screen.findByText('+$19.00');
  await fireEvent.press(screen.getByRole('button', { name: 'Game type: All game types' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Flips' }));
  // One flip: the net still shows, the trends wait.
  expect(await screen.findByText('+$4.00')).toBeTruthy();
  expect(screen.getByText('Log a few more to unlock trends')).toBeTruthy();
  expect(screen.getByText('1 of 3 sessions')).toBeTruthy();
  expect(screen.queryByText('Best night')).toBeNull();
  results.mockResolvedValueOnce([]);
  await fireEvent.press(screen.getByRole('radio', { name: 'Last 7 days' }));
  expect(await screen.findByText('0 of 3 sessions')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Log a session' }));
  expect(router.push).toHaveBeenCalledWith('/log/new');
});

test('the share icon sends the card as a tall or square picture, or saves it', async () => {
  const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((_o, cb) => cb(1));
  await render(<StatsScreen />);
  await screen.findByText('+$19.00');
  await fireEvent.press(screen.getByRole('button', { name: 'Share your stats' }));
  await waitFor(() => expect(sendImage).toHaveBeenCalledWith('file:///tmp/graph.png', 'Send stats'));
  expect((captureImage as jest.Mock).mock.calls.at(-1)?.[1]).toEqual({ width: 1080, height: 1080 });
  sheet.mockImplementation((_o, cb) => cb(2));
  await fireEvent.press(screen.getByRole('button', { name: 'Share your stats' }));
  await waitFor(() => expect(saveToPhotos).toHaveBeenCalled());
  expect((captureImage as jest.Mock).mock.calls.at(-1)?.[1]).toEqual({ width: 1080, height: 1920 });
  sheet.mockRestore();
});

test('picking another time frame reloads your results', async () => {
  await render(<StatsScreen />);
  await fireEvent.press(screen.getByRole('radio', { name: 'Last 7 days' }));
  await waitFor(() => expect(results).toHaveBeenCalledTimes(2));
  const weekFrom = new Date(results.mock.calls[1][0].from).getTime();
  expect(Date.now() - weekFrom).toBeGreaterThan(6.9 * 24 * 3600 * 1000);
  expect(Date.now() - weekFrom).toBeLessThan(7.1 * 24 * 3600 * 1000);
  expect(screen.getByText('7D')).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', { name: 'This year' }));
  await waitFor(() => expect(results).toHaveBeenCalledTimes(3));
  expect(new Date(results.mock.calls[2][0].from).getMonth()).toBe(0);
});

test('custom shows from and to dates', async () => {
  await render(<StatsScreen />);
  await fireEvent.press(screen.getByRole('radio', { name: 'Custom' }));
  expect(screen.getByText('From')).toBeTruthy();
  expect(screen.getByText('To')).toBeTruthy();
});

test('the pinned bar filters by logs and game type', async () => {
  await render(<StatsScreen />);
  expect(await screen.findByText('+$19.00')).toBeTruthy();
  await waitFor(() => expect(myGroups).toHaveBeenCalled());
  await fireEvent.press(screen.getByRole('button', { name: 'Logs: All logs' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Personal logs' }));
  expect(await screen.findByText('-$10.00')).toBeTruthy();
  expect(screen.getByText('All game types · Personal logs')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Logs: Personal logs' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'All logs' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Game type: All game types' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Flips' }));
  expect(await screen.findByText('+$4.00')).toBeTruthy();
});

test('there are four tabs, and Advanced shows every stat with an (i)', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await render(<StatsScreen />);
  await screen.findByText('+$19.00');
  expect(screen.getAllByRole('tab').map((t) => t.props.accessibilityLabel)).toEqual(['Overview', 'Graphs', 'Advanced', 'Rivals']);
  expect(screen.queryByText('Longest win streak')).toBeNull();
  await fireEvent.press(screen.getByRole('tab', { name: 'Advanced' }));
  expect(screen.getByText('Win rate')).toBeTruthy();
  expect(screen.getByText('67%')).toBeTruthy();
  expect(screen.getByText('2 sessions')).toBeTruthy(); // longest win streak
  expect(screen.getByText('Longest loss streak')).toBeTruthy();
  expect(screen.getByText('1 session')).toBeTruthy();
  expect(screen.getByText('+$2.50/hr')).toBeTruthy();
  expect(screen.getByText('Comeback rate')).toBeTruthy();
  expect(screen.getByText('50%')).toBeTruthy();
  expect(screen.getByText('2 rebuys')).toBeTruthy();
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
  await fireEvent.press(screen.getByRole('tab', { name: 'Graphs' }));
  expect(await screen.findByLabelText(/^Bankroll graph/)).toBeTruthy();
}

test('the graph starts with just you over the time frame', async () => {
  await openGraphs();
  // Titled with your name, not "Bankroll".
  expect(screen.getByText('Lucas')).toBeTruthy();
  expect(screen.queryByText('Bankroll')).toBeNull();
  expect(screen.getByText('All time · All game types')).toBeTruthy();
  expect(series.mock.calls[0][0]).toEqual([]);
});

test('the pinned game type narrows Overview, Advanced and the graph together', async () => {
  await openGraphs();
  await fireEvent.press(screen.getByRole('button', { name: 'Game type: All game types' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Flips' }));
  await waitFor(() => expect(series).toHaveBeenLastCalledWith([], expect.anything(), 'flips'));
  expect(screen.getByText(/· Flips$/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('tab', { name: 'Overview' }));
  expect(await screen.findByText('+$4.00')).toBeTruthy();
  // There's only one game type menu on the screen.
  expect(screen.getAllByRole('button', { name: /^Game type/ })).toHaveLength(1);
});

test('Compare adds friends to the graph', async () => {
  await openGraphs();
  await fireEvent.press(screen.getByRole('button', { name: 'Friends: Pick friends' }));
  expect(await screen.findByText('Pick up to 10.')).toBeTruthy();
  expect(screen.getByText('@bob')).toBeTruthy();
  await fireEvent.press(await screen.findByRole('checkbox', { name: 'Bob' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(series).toHaveBeenLastCalledWith(['bob'], expect.anything(), null));
  expect(screen.getByRole('button', { name: 'Friends: Bob' })).toBeTruthy();
  expect(screen.getByText('You vs Bob')).toBeTruthy();
});

test('Compare can pick a group instead: everyone in it goes on the graph, and you can hide people', async () => {
  await openGraphs();
  await waitFor(() => expect(myGroups).toHaveBeenCalled());
  await fireEvent.press(screen.getByRole('button', { name: 'Group: Pick group' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Friday' }));
  await waitFor(() => expect(groupSeries).toHaveBeenCalledWith('g1', expect.anything(), null));
  expect(await screen.findByText('-$15.00')).toBeTruthy();
  expect(screen.getAllByText('Friday').length).toBeGreaterThan(0);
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
  // Back to no group: just you again.
  await fireEvent.press(screen.getByRole('button', { name: 'Group: Friday' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'No group' }));
  await waitFor(() => expect(series).toHaveBeenLastCalledWith([], expect.anything(), null));
  expect(screen.queryByRole('button', { name: /^Players/ })).toBeNull();
});

test('picking a friend takes the group off the graph', async () => {
  await openGraphs();
  await waitFor(() => expect(myGroups).toHaveBeenCalled());
  await fireEvent.press(screen.getByRole('button', { name: 'Group: Pick group' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Friday' }));
  await screen.findByRole('button', { name: 'Players: Everyone' });
  await fireEvent.press(screen.getByRole('button', { name: 'Friends: Pick friends' }));
  await fireEvent.press(await screen.findByRole('checkbox', { name: 'Bob' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(series).toHaveBeenLastCalledWith(['bob'], expect.anything(), null));
  expect(screen.getByRole('button', { name: 'Group: Pick group' })).toBeTruthy();
  expect(screen.getByText('You vs Bob')).toBeTruthy();
});

test('a group in the Logs menu narrows the lines to that group', async () => {
  await openGraphs();
  await waitFor(() => expect(myGroups).toHaveBeenCalled());
  await fireEvent.press(screen.getByRole('button', { name: 'Logs: All logs' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Sunday' }));
  // Only the +$5 Sunday session is left on your line: your net, and your best night.
  expect(await screen.findAllByText('+$5.00')).toHaveLength(2);
  expect(groupSeries).not.toHaveBeenCalled();
});

test('Personal logs in the bar shows only your personal logs on the graph', async () => {
  await openGraphs();
  await fireEvent.press(screen.getByRole('button', { name: 'Logs: All logs' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Personal logs' }));
  // Only the -$10 personal log is left on your line: your net, and your worst night.
  expect(await screen.findAllByText('-$10.00')).toHaveLength(2);
  expect(screen.getByText('All time · All game types · Personal logs')).toBeTruthy();
});

test('the share icon in the graph corner sends a tall or square picture, or saves one', async () => {
  const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((_o, cb) => cb(0));
  await openGraphs();
  // No big buttons under the graph any more.
  expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Save to Photos' })).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Share graph' }));
  await waitFor(() => expect(sendImage).toHaveBeenCalledWith('file:///tmp/graph.png'));
  expect((captureImage as jest.Mock).mock.calls.at(-1)?.[1]).toEqual({ width: 1080, height: 1920 });
  sheet.mockImplementation((_o, cb) => cb(1));
  await fireEvent.press(screen.getByRole('button', { name: 'Share graph' }));
  await waitFor(() => expect(captureImage).toHaveBeenCalledTimes(2));
  expect((captureImage as jest.Mock).mock.calls.at(-1)?.[1]).toEqual({ width: 1080, height: 1080 });
  sheet.mockImplementation((_o, cb) => cb(2));
  await fireEvent.press(screen.getByRole('button', { name: 'Share graph' }));
  await waitFor(() => expect(saveToPhotos).toHaveBeenCalledWith('file:///tmp/graph.png'));
  expect(sheet.mock.calls[0][0].options).toEqual(['Send (tall, for stories)', 'Send (square, for group chats)', 'Save to Photos', 'Cancel']);
  sheet.mockRestore();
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
  await fireEvent.press(screen.getByRole('radio', { name: 'Last 90 days' }));
  await fireEvent.press(screen.getByRole('tab', { name: 'Rivals' }));
  expect(await screen.findByText('4–2 · 6 sessions')).toBeTruthy();
  expect(screen.getByText('You +$30.00')).toBeTruthy();
  expect((getRivals as jest.Mock).mock.calls[0][0].from).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', { name: 'Beat you' }));
  expect(screen.queryByText('Bob')).toBeNull();
  expect(screen.getByText('Amy')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Rivalry with Amy' }));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/rival/[id]', params: { id: 'amy', period: '90d' } });
});
