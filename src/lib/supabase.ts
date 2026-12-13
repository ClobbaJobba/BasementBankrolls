import { createClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { AppState } from 'react-native';

import type { Database } from '../api/database.types';
import { createChunkedSecureStore } from './chunkedSecureStore';
import { readSupabaseConfig } from './supabaseConfig';

// Expo only fills in EXPO_PUBLIC_* variables when they are written out in full like this.
const config = readSupabaseConfig({
  EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
});

/** The one Supabase client the whole app uses. Keeps the sign-in session in the iPhone keychain. */
export const supabase = createClient<Database>(config.url, config.publishableKey, {
  auth: {
    storage: createChunkedSecureStore(SecureStore),
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// Only refresh the sign-in token while the app is on screen, as Supabase recommends for mobile.
AppState.addEventListener('change', (state) => {
  if (state === 'active') {
    supabase.auth.startAutoRefresh();
  } else {
    supabase.auth.stopAutoRefresh();
  }
});
