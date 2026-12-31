import { OFFENSIVE_TEXT } from '../../lib/offensive';
import type { UsernameError } from '../../lib/username';

export const usernameErrorText: Record<UsernameError, string> = {
  length: 'Usernames are 3 to 20 characters.',
  chars: 'Use only letters, numbers and underscores.',
  start: 'Usernames must start with a letter.',
  blocked: "That username isn't available.",
};

export function apiErrorText(code: string): string {
  switch (code) {
    case 'username_taken':
      return 'That username is taken.';
    case 'invalid_username':
      return "That username isn't allowed.";
    case 'invalid_display_name':
      return 'Enter a display name (up to 40 characters).';
    case 'profile_load_failed':
      return "Your username was saved, but your profile couldn't be loaded. Check your connection and tap Continue again.";
    case 'offensive_words':
      return OFFENSIVE_TEXT;
    default:
      return 'Something went wrong. Check your connection and try again.';
  }
}
