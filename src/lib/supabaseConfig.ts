export interface SupabaseConfig {
  url: string;
  publishableKey: string;
}

type Env = Record<string, string | undefined>;

const REQUIRED = ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY'] as const;

/** Reads the Supabase settings from environment variables, with a helpful error if any are missing. */
export function readSupabaseConfig(env: Env): SupabaseConfig {
  const missing = REQUIRED.filter((name) => !env[name]?.trim());
  if (missing.length > 0) {
    throw new Error(`Missing ${missing.join(', ')}. Copy .env.example to .env and fill them in.`);
  }
  return {
    url: env.EXPO_PUBLIC_SUPABASE_URL!.trim(),
    publishableKey: env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!.trim(),
  };
}
