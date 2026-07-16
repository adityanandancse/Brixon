// Thin helper for calling the Supabase REST / Admin API with the service-role
// key. The key is read from env and set in both the apikey and Authorization
// headers, which is what Supabase expects for privileged (RLS-bypassing) calls.
// The key is never logged.

export interface SupabaseServiceEnv {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
}

export function adminFetch(
  env: SupabaseServiceEnv,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers)
  headers.set('apikey', env.SUPABASE_SERVICE_ROLE_KEY)
  headers.set('Authorization', `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`)
  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  return fetch(`${env.SUPABASE_URL}${path}`, { ...init, headers })
}
