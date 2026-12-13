export function groupErrorText(code: string): string {
  switch (code) {
    case 'invalid_group_name':
      return 'Give the group a name (up to 60 characters).';
    case 'invalid_currency':
      return 'Pick a currency.';
    case 'invalid_invite':
      return "That invite link doesn't work any more. Ask for a new one.";
    case 'invalid_user':
      return "We couldn't find anyone you can add with that username.";
    case 'not_allowed':
      return 'Only the group owner or an admin can do that.';
    default:
      return 'Something went wrong. Check your connection and try again.';
  }
}
