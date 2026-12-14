import { createClient, SupabaseClient } from '@supabase/supabase-js';

/**
 * Supabase backs Watch Together on static hosting (GitHub Pages), where the
 * Express server and Firebase Cloud Functions are both unavailable.
 *
 * The publishable key is safe to ship: every write goes through the
 * SECURITY DEFINER functions in `supabase/migrations`, which validate the
 * payload and derive the actor from the guest id passed by the client.
 */
const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? 'https://doyqzmtubelwzzichvnj.supabase.co').replace(/\/+$/, '');

const SUPABASE_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY ??
  'sb_publishable_E7NChj6p484oEP12QVupUQ_WzVT6Gt6';

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      realtime: { params: { eventsPerSecond: 8 } },
    });
  }
  return client;
}

export const supabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);
