import { fireEvent, render, screen } from '@testing-library/react-native';

import { FindPeopleScreen } from '../FindPeopleScreen';
import { searchUsers } from '../../../api/people';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/people', () => ({ searchUsers: jest.fn().mockResolvedValue([]) }));

test('typing searches usernames', async () => {
  (searchUsers as jest.Mock).mockResolvedValue([{ id: 'u2', username: 'bob', displayName: 'Bob' }]);
  await render(<FindPeopleScreen />);
  await fireEvent.changeText(screen.getByLabelText('Find people'), 'bo');
  expect(await screen.findByText('@bob')).toBeTruthy();
  expect(searchUsers).toHaveBeenLastCalledWith('bo');
});
