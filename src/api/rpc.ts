/**
 * Errors from the database, turned into short codes the screens can show messages for.
 * Database functions raise errors like `raise exception 'username_taken'`; this file
 * recognises those codes. Anything else becomes "unexpected".
 */

const knownErrors = new Set<string>([
  'not_signed_in',
  'not_allowed',
  'invalid_username',
  'invalid_display_name',
  'username_taken',
  'unknown_game',
  'offensive_words',
]);

/** A short error code such as 'username_taken', or 'unexpected' for anything unrecognised. */
export type ApiErrorCode = string;

export class ApiError extends Error {
  constructor(
    public readonly code: ApiErrorCode,
    message?: string,
    /** Extra information some errors carry, e.g. which players still need to cash out. */
    public readonly detail?: string,
  ) {
    super(message ?? code);
    this.name = 'ApiError';
  }
}

/** Registers more error codes. Each feature's API file adds the codes its database functions raise. */
export function addKnownErrors(codes: readonly string[]): void {
  for (const c of codes) knownErrors.add(c);
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  const e = (error ?? {}) as { message?: string; code?: string; details?: string | null };
  const message = typeof e.message === 'string' ? e.message : '';
  const first = message.split(/[:\s]/)[0];
  if (knownErrors.has(first)) return new ApiError(first, message, e.details ?? undefined);
  if (e.code === '42501') return new ApiError('not_allowed', message);
  return new ApiError('unexpected', message || String(error));
}

/** Unwraps a Supabase `{ data, error }` result: returns data, or throws an ApiError. */
export function unwrap<T>(result: { data: T | null; error: unknown }): T {
  if (result.error) throw toApiError(result.error);
  return result.data as T;
}
