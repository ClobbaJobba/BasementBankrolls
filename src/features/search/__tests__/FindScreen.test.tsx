import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { findPeople, followUser, hideSuggestion, listPeopleYouMayKnow } from '../../../api/people';
import { FindScreen, foundReason } from '../FindScreen';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn() }, Stack: { Screen: () => null } }));
jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../ui/Avatar', () => ({ Avatar: () => null }));
jest.mock('../../../api/people', () => ({
  ...jest.requireActual('../../../api/people'),
  findPeople: jest.fn(),
  listPeopleYouMayKnow: jest.fn(),
  followUser: jest.fn(),
  hideSuggestion: jest.fn(),
}));

const owen = { id: 'u1', username: 'owen_k', displayName: 'Owen', mutualCount: 1, mutualNames: ['Ryan'], groupName: null, sessionsTogether: 0 };

beforeEach(() => {
  jest.clearAllMocks();
  (listPeopleYouMayKnow as jest.Mock).mockResolvedValue([owen]);
  (findPeople as jest.Mock).mockResolvedValue([]);
  (followUser as jest.Mock).mockResolvedValue('active');
  (hideSuggestion as jest.Mock).mockResolvedValue(undefined);
});

test('before typing: people you may know, with why, Follow and ✕', async () => {
  await render(<FindScreen />);
  expect(await screen.findByText('People you may know')).toBeTruthy();
  expect(screen.getByText('Friends with Ryan')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Follow, Owen' }));
  await waitFor(() => expect(followUser).toHaveBeenCalledWith('u1'));
  expect(await screen.findByRole('button', { name: 'Following, Owen' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Hide Owen' }));
  expect(hideSuggestion).toHaveBeenCalledWith('person', 'u1');
  expect(await screen.findByText('Find people')).toBeTruthy();
});

test('typing searches by name, with follow status in the row', async () => {
  (findPeople as jest.Mock).mockResolvedValue([
    { id: 'u2', username: 'ryan', displayName: 'Ryan', mutualCount: 0, iFollow: 'active', followsMe: true },
    { id: 'u3', username: 'rykim', displayName: 'Ryan Kim', mutualCount: 3, iFollow: null, followsMe: false },
    { id: 'u4', username: 'brye', displayName: 'Bryce', mutualCount: 0, iFollow: 'pending', followsMe: false },
  ]);
  await render(<FindScreen />);
  await fireEvent.changeText(screen.getByLabelText('Search people'), 'ry');
  expect(await screen.findByRole('button', { name: 'Following, Ryan' })).toBeTruthy();
  expect(screen.getByText('Friends')).toBeTruthy();
  expect(screen.getByText('3 friends in common')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Follow, Ryan Kim' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Requested, Bryce' })).toBeTruthy();
  expect(findPeople).toHaveBeenLastCalledWith('ry');
});

test('nothing found', async () => {
  await render(<FindScreen />);
  await fireEvent.changeText(screen.getByLabelText('Search people'), 'zzq');
  expect(await screen.findByText('No one by that name')).toBeTruthy();
});

test('reasons for a search result', () => {
  expect(foundReason({ id: 'a', username: 'a', displayName: 'A', mutualCount: 0, iFollow: null, followsMe: true })).toBe('Follows you');
  expect(foundReason({ id: 'a', username: 'a', displayName: 'A', mutualCount: 1, iFollow: null, followsMe: false })).toBe('1 friend in common');
  expect(foundReason({ id: 'a', username: 'a', displayName: 'A', mutualCount: 0, iFollow: null, followsMe: false })).toBeNull();
});
