import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Browser Supabase client (existing project — notun DB na).
 * Needs (Vercel env, pore add korlei hobe — build er jonno lagbe na):
 *   NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY
 * Missing env = null (UI setup message dekhabe, crash korbe na).
 */
let client: SupabaseClient | null | undefined;

export function supabaseUrl(): string {
  return process.env.NEXT_PUBLIC_SUPABASE_URL || "";
}

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
    if (!url || !key) {
      client = null;
      return null;
    }
    // 30-din login: session browser-e save + token auto-refresh (explicit chara kokhono off na)
    client = createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
    return client;
  } catch {
    client = null;
    return null;
  }
}
