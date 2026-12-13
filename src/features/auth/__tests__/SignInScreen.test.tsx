import { fireEvent, render, screen } from '@testing-library/react-native';

import { sendEmailCode, verifyEmailCode } from '../../../lib/emailSignIn';
import { SignInScreen } from '../SignInScreen';

jest.mock('../../../lib/emailSignIn', () => ({
  ...jest.requireActual('../../../lib/emailSignIn'),
  sendEmailCode: jest.fn(),
  verifyEmailCode: jest.fn(),
}));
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
  expect(await screen.findByText('We sent a sign-in code to lucas@example.com.')).toBeTruthy();
}

test('emails a code, then signs in with it', async () => {
  await getToCodeStep();
  verify.mockResolvedValue('signed_in');
  await fireEvent.changeText(screen.getByLabelText('Code'), '123456');
  await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
  expect(verify).toHaveBeenCalledWith('lucas@example.com', '123456');
});

test('explains a wrong code', async () => {
  await getToCodeStep();
  verify.mockResolvedValue('wrong_code');
  await fireEvent.changeText(screen.getByLabelText('Code'), '000000');
  await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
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

test('accepts the 8-digit codes hosted Supabase sends by default', async () => {
  await getToCodeStep();
  verify.mockResolvedValue('signed_in');
  await fireEvent.changeText(screen.getByLabelText('Code'), '12345678');
  await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
  expect(verify).toHaveBeenCalledWith('lucas@example.com', '12345678');
});
