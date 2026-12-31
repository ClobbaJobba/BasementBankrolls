import { OFFENSIVE_TEXT } from '../../lib/offensive';

export function groupErrorText(code: string): string {
  switch (code) {
    case 'invalid_group_name':
      return 'Give the group a name (up to 60 characters).';
    case 'invalid_currency':
      return 'Pick a currency.';
    case 'invalid_invite':
      return "That code doesn't match a group. Check it, or ask for the group's current code.";
    case 'invalid_user':
      return "We couldn't find anyone you can add with that username.";
    case 'invalid_description':
      return 'Keep the description to 300 characters.';
    case 'invalid_tiers':
      return 'Give every tier a name (up to 20 characters) and an emoji.';
    case 'rules_too_long':
      return 'Keep the house rules to 2,000 characters and the bank note to 500.';
    case 'member_in_live_session':
      return "They're in a live session here, or running one. Remove them once it's over.";
    case 'invalid_photo':
    case 'upload_failed':
      return "That picture didn't upload. Try again.";
    case 'not_allowed':
      return 'Only the group owner or an admin can do that.';
    case 'offensive_words':
      return OFFENSIVE_TEXT;
    default:
      return 'Something went wrong. Check your connection and try again.';
  }
}
