import { fireEvent, render, screen } from '@testing-library/react-native';

import { CommentsScreen } from '../CommentsScreen';

jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useLocalSearchParams: () => ({ key: 'group:s1:' }) }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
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

test('shows a post’s comments and adds yours to the end', async () => {
  mockGet.mockResolvedValue([comment('c1', 'dave', 'nice run')]);
  mockAdd.mockResolvedValue(comment('c2', 'alice', 'thanks!'));
  await render(<CommentsScreen />);
  expect(await screen.findByText('nice run')).toBeTruthy();
  expect(mockGet).toHaveBeenCalledWith('group:s1:');
  await fireEvent.changeText(screen.getByLabelText('Add a comment'), 'thanks!');
  await fireEvent.press(screen.getByLabelText('Post comment'));
  expect(mockAdd).toHaveBeenCalledWith('group:s1:', 'thanks!');
  expect(await screen.findByText('thanks!')).toBeTruthy();
});

test('says so when nobody has commented', async () => {
  mockGet.mockResolvedValue([]);
  await render(<CommentsScreen />);
  expect(await screen.findByText(/No comments yet/)).toBeTruthy();
});
