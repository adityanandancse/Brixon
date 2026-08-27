import { createClient } from '@supabase/supabase-js'
import { authStorage } from './storage'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Missing Supabase configuration. Set VITE_SUPABASE_URL and ' +
      'VITE_SUPABASE_ANON_KEY in your .env (see .env.example).',
  )
}

/**
 * Singleton Supabase client for the whole app.
 *
 * detectSessionInUrl is OFF on purpose. Email pre-fetchers (link scanners in
 * inbox providers) do a headless GET on invite/reset links; with auto-detect
 * on, that GET consumes the single-use token before the human ever clicks,
 * leaving the real user with an "invalid/expired" error. Instead the
 * accept-invite and reset-password pages read token_hash from the URL and only
 * call verifyOtp when the user actually submits the form — a scanner never
 * clicks, so the token survives for the real user.
 */
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: authStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
})
