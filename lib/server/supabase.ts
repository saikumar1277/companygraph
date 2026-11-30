import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseConfig } from "@/lib/server/config";

let client: SupabaseClient | null = null;

/**
 * Service-role Supabase client. Server-only: it bypasses Row Level Security,
 * so every query that uses it must filter by the signed-in user's id.
 */
export function supabaseAdmin(): SupabaseClient {
  if (!client) {
    const { url, serviceKey } = supabaseConfig();
    client = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { "x-application-name": "companygraph" } },
    });
  }
  return client;
}
