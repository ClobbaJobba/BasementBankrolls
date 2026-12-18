import { fireEvent, render, screen } from '@testing-library/react-native';

import { CommentsScreen } from '../CommentsScreen';

const mockBack = jest.fn();
jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: () => mockBack() }, useLocalSearchParams: () => ({ key: 'group:s1:' }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { display_name: 'Alice', avatar_url: null } }) }));
const mockGet = jest.fn();
const mockAdd = jest.fn();
jest.mock('../../../api/feed', () => ({
  getPostComments: (...a: unknown[]) => mockGet(...a),
  addPostComment: (...a: unknown[]) => mockAdd(...a),
  deletePostComment: jest.fn(),
}));

const comment = (id: string, username: string, body: string) => ({
  id, userId: username, name: username, username, avatar: null, body, createdAt: '2026-12-13T20:00:00Z', canDelete: false,
});

test('shows a post’s comments and sends yours with the send button', async () => {
  mockGet.mockResolvedValue([comment('c1', 'dave', 'nice run')]);
  mockAdd.mockResolvedValue(comment('c2', 'alice', 'thanks!'));
  await render(<CommentsScreen />);
  expect(await screen.findByText('nice run')).toBeTruthy();
  expect(mockGet).toHaveBeenCalledWith('group:s1:');
  // Nothing to send yet: the button is off.
  expect(screen.getByLabelText('Send comment')).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText('Add a comment'), 'thanks!');
  await fireEvent.press(screen.getByLabelText('Send comment'));
  expect(mockAdd).toHaveBeenCalledWith('group:s1:', 'thanks!');
  expect(await screen.findByText('thanks!')).toBeTruthy();
});

test('says so when nobody has commented', async () => {
  mockGet.mockResolvedValue([]);
  await render(<CommentsScreen />);
  expect(await screen.findByText(/No comments yet/)).toBeTruthy();
});

test('the sheet closes from its X or by tapping above it', async () => {
  mockGet.mockResolvedValue([]);
  await render(<CommentsScreen />);
  await screen.findByText(/No comments yet/);
  await fireEvent.press(screen.getByLabelText('Close'));
  await fireEvent.press(screen.getByLabelText('Close comments'));
  expect(mockBack).toHaveBeenCalledTimes(2);
});
