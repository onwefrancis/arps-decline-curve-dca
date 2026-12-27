import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabase: SupabaseClient | null =
  url && anonKey ? createClient(url, anonKey) : null;

export const persistenceMode = supabase
  ? 'Supabase (live — forecast scenarios saved to decline_forecasts)'
  : 'Browser local storage (demo mode — set VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY and run supabase/schema.sql to enable Supabase persistence)';
