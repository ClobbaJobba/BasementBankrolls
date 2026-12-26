import { fireEvent, render, screen } from '@testing-library/react-native';

import { sendEmailCode, verifyEmailCode } from '../../../lib/emailSignIn';
import { SignInScreen } from '../SignInScreen';

jest.mock('../../../lib/emailSignIn', () => ({
  ...jest.requireActual('../../../lib/emailSignIn'),
  sendEmailCode: jest.fn(),
  verifyEmailCode: jest.fn(),
}));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('../../../lib/appleSignIn', () => ({ signInWithApple: jest.fn() }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ setSuggestedName: jest.fn() }) }));

const send = sendEmailCode as jest.Mock;
const verify = verifyEmailCode as jest.Mock;

beforeEach(() => {
  send.mockReset();
  verify.mockReset();
});

async function getToCodeStep() {
  send.mockResolvedValue('sent');
  await render(<SignInScreen />);
  await fireEvent.changeText(screen.getByLabelText('Email'), 'lucas@example.com');
  await fireEvent.press(screen.getByRole('button', { name: 'Email me a code' }));
  expect(await screen.findByText('✉️ lucas@example.com')).toBeTruthy();
  expect(screen.queryByText('Basement Poker')).toBeNull();
}

test('emails a code, then signs in with it', async () => {
  await getToCodeStep();
  verify.mockResolvedValue('signed_in');
  await fireEvent.changeText(screen.getByLabelText('Code'), '1234');
  expect(verify).not.toHaveBeenCalled();
  expect(screen.getByText('4')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Code'), '123456');
  expect(verify).toHaveBeenCalledWith('lucas@example.com', '123456');
});

test('explains a wrong code', async () => {
  await getToCodeStep();
  verify.mockResolvedValue('wrong_code');
  await fireEvent.changeText(screen.getByLabelText('Code'), '000000');
  expect(await screen.findByText("That code didn't work. Check the email or send a new one.")).toBeTruthy();
});

test('explains a bad email', async () => {
  send.mockResolvedValue('invalid_email');
  await render(<SignInScreen />);
  await fireEvent.changeText(screen.getByLabelText('Email'), 'nope');
  await fireEvent.press(screen.getByRole('button', { name: 'Email me a code' }));
  expect(await screen.findByText('Enter a valid email address.')).toBeTruthy();
});

test('can go back and change the email', async () => {
  await getToCodeStep();
  await fireEvent.press(screen.getByRole('button', { name: 'Use a different email' }));
  expect(screen.getByLabelText('Email')).toBeTruthy();
});

test('the first screen is the icon and name, then email', async () => {
  await render(<SignInScreen />);
  expect(screen.getByText('Basement Poker')).toBeTruthy();
  expect(screen.queryByText(/Track your home game/)).toBeNull();
});

test('can send a new code', async () => {
  await getToCodeStep();
  await fireEvent.press(screen.getByRole('button', { name: 'Send a new code' }));
  expect(await screen.findByText('New code sent')).toBeTruthy();
  expect(send).toHaveBeenCalledTimes(2);
});
