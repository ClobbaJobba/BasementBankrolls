import { fireEvent, render, screen } from '@testing-library/react-native';

import { ProfileLink } from '../ProfileLink';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

test('a name with an account opens their profile', async () => {
  const { router } = jest.requireMock('expo-router');
  await render(<ProfileLink userId="u2" name="Bob">Bob (@bob)</ProfileLink>);
  await fireEvent.press(screen.getByRole('link', { name: "Open Bob's profile" }));
  expect(router.push).toHaveBeenCalledWith('/user/u2');
});

test('a name without an account is plain text', async () => {
  await render(<ProfileLink userId={null} name="Unknown Player 1" />);
  expect(screen.getByText('Unknown Player 1')).toBeTruthy();
  expect(screen.queryByRole('link')).toBeNull();
});
