/**
 * Public web pages the app links to. The privacy policy is docs/privacy.md, published to
 * GitHub Pages by .github/workflows/privacy-page.yml whenever it changes on main.
 */
export const PRIVACY_POLICY_URL = 'https://clobbajobba.github.io/BasementBankrolls/privacy/';

/** Where a group's join link lands: docs/join/index.html, published the same way. */
const JOIN_URL = 'https://clobbajobba.github.io/BasementBankrolls/join/';

/** The link to share for an invite code. The code goes after the #, which browsers never send to the website. */
export function joinLink(code: string): string {
  return `${JOIN_URL}#${code}`;
}

/** The invite code in a link that opened the app (basementbankrolls://join/K7Q2MX), or null for any other link. */
export function joinCodeFrom(url: string | null): string | null {
  return url?.match(/[/]join[/]([A-Za-z0-9]{6})(?=$|[/?#])/)?.[1].toUpperCase() ?? null;
}

/** The National Council on Problem Gambling's help page: the US helpline by phone, text or chat. */
export const GAMBLING_HELP_URL = 'https://www.ncpgambling.org/help-treatment/';
