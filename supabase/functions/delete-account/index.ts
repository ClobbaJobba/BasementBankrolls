// Edge Function: delete the signed-in user's account. Runs on Supabase (Deno), with the
// project's secret key, which never leaves the server.
//
// Apple secrets to set (npx supabase secrets set ...), from the Apple Developer site:
//   APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY (the .p8 file's contents),
//   APPLE_CLIENT_ID (the app's bundle ID, com.basementbankrolls.app).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { importPKCS8, SignJWT } from 'npm:jose@5';

import { handleDeleteAccount } from './handler.ts';

const url = Deno.env.get('SUPABASE_URL')!;
const secretKey =
  (JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>).default ??
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });

/** Apple's "client secret" is a short-lived JWT signed with the app's private key. */
async function appleClientSecret(): Promise<string | null> {
  const teamId = Deno.env.get('APPLE_TEAM_ID');
  const keyId = Deno.env.get('APPLE_KEY_ID');
  const privateKey = Deno.env.get('APPLE_PRIVATE_KEY');
  const clientId = Deno.env.get('APPLE_CLIENT_ID');
  if (!teamId || !keyId || !privateKey || !clientId) return null;
  const key = await importPKCS8(privateKey.replace(/\\n/g, '\n'), 'ES256');
  return await new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: keyId })
    .setIssuer(teamId)
    .setSubject(clientId)
    .setAudience('https://appleid.apple.com')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(key);
}

async function revokeApple(authorizationCode: string): Promise<boolean> {
  const clientSecret = await appleClientSecret();
  const clientId = Deno.env.get('APPLE_CLIENT_ID');
  if (!clientSecret || !clientId) return false;

  const form = (fields: Record<string, string>) => ({
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields),
  });
  const tokenRes = await fetch(
    'https://appleid.apple.com/auth/token',
    form({ client_id: clientId, client_secret: clientSecret, code: authorizationCode, grant_type: 'authorization_code' }),
  );
  if (!tokenRes.ok) return false;
  const { refresh_token: refreshToken } = (await tokenRes.json()) as { refresh_token?: string };
  if (!refreshToken) return false;
  const revokeRes = await fetch(
    'https://appleid.apple.com/auth/revoke',
    form({ client_id: clientId, client_secret: clientSecret, token: refreshToken, token_type_hint: 'refresh_token' }),
  );
  return revokeRes.ok;
}

Deno.serve((req) =>
  handleDeleteAccount(req, {
    getUserId: async (authHeader) => {
      const { data, error } = await admin.auth.getUser(authHeader.replace(/^Bearer\s+/i, ''));
      return error || !data.user ? null : data.user.id;
    },
    revokeApple,
    anonymizeUser: async (userId) => {
      const { error } = await admin.rpc('anonymize_user', { p_user: userId });
      if (error) throw new Error(error.message);
    },
    deleteAuthUser: async (userId) => {
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) throw new Error(error.message);
    },
    log: (m) => console.error(m),
  }),
);
