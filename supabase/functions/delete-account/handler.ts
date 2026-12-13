/**
 * Delete-account logic, kept free of Deno- or npm-specific imports so it can be unit tested
 * with Jest. index.ts wires in the real Supabase and Apple calls.
 *
 * Steps (Apple requires apps with Sign in with Apple to revoke the user's Apple token when
 * they delete their account):
 *   1. Work out who is calling, from their sign-in token.
 *   2. Exchange the fresh Apple authorization code (from a quick re-sign-in in the app)
 *      for a refresh token, then revoke it at Apple.
 *   3. Unlink their history and delete their data (public.anonymize_user).
 *   4. Delete the sign-in account itself.
 */

export interface DeleteAccountDeps {
  /** The user id for this request's sign-in token, or null if it isn't valid. */
  getUserId(authHeader: string): Promise<string | null>;
  /** Revokes the user's Apple tokens. Resolves false if Apple isn't configured or refused. */
  revokeApple(authorizationCode: string): Promise<boolean>;
  anonymizeUser(userId: string): Promise<void>;
  deleteAuthUser(userId: string): Promise<void>;
  log(message: string): void;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export async function handleDeleteAccount(req: Request, deps: DeleteAccountDeps): Promise<Response> {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const auth = req.headers.get('Authorization');
  const userId = auth ? await deps.getUserId(auth) : null;
  if (!userId) return json(401, { error: 'not_signed_in' });

  let code: unknown;
  try {
    code = ((await req.json()) as { authorizationCode?: unknown }).authorizationCode;
  } catch {
    code = undefined;
  }

  // Revoking is best effort: if Apple is down, the person's request to delete their data
  // still wins. The failure is logged so it can be retried by hand.
  // Email accounts send no code: there's no Apple link to revoke.
  let appleRevoked = false;
  if (typeof code === 'string' && code.length > 0) {
    try {
      appleRevoked = await deps.revokeApple(code);
    } catch (e) {
      deps.log(`apple revoke failed for ${userId}: ${String(e)}`);
    }
    if (!appleRevoked) deps.log(`apple token not revoked for ${userId}`);
  }

  try {
    await deps.anonymizeUser(userId);
    await deps.deleteAuthUser(userId);
  } catch (e) {
    deps.log(`delete failed for ${userId}: ${String(e)}`);
    return json(500, { error: 'delete_failed' });
  }
  return json(200, { deleted: true, appleRevoked });
}
