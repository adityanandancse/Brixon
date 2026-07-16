// Auth helper: resolve a Supabase JWT to a user, then confirm that user is a
// Brixon admin. Tokens and keys are never logged.

export interface AuthEnv {
  SUPABASE_URL: string
  SUPABASE_ANON_KEY: string
  SUPABASE_SERVICE_ROLE_KEY: string
}

export interface SupabaseUser {
  id: string
  email?: string
  [key: string]: unknown
}

export type VerifyAdminResult =
  | { ok: true; user: SupabaseUser; role: string | null }
  | { ok: false; status: 401 | 403 }

export async function verifyAdmin(request: Request, env: AuthEnv): Promise<VerifyAdminResult> {
  const authHeader = request.headers.get('Authorization')
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401 }
  }
  const token = authHeader.slice('Bearer '.length).trim()
  if (!token) {
    return { ok: false, status: 401 }
  }

  // Resolve the user from the JWT using the public auth endpoint + anon key.
  const userResp = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: env.SUPABASE_ANON_KEY,
    },
  })
  if (!userResp.ok) {
    return { ok: false, status: 401 }
  }
  const user = (await userResp.json()) as SupabaseUser
  if (!user || typeof user.id !== 'string' || !user.id) {
    return { ok: false, status: 401 }
  }

  // Confirm admin status via the service-role key against brixon_admins.
  const adminResp = await fetch(
    `${env.SUPABASE_URL}/rest/v1/brixon_admins?id=eq.${encodeURIComponent(user.id)}&select=id,role`,
    {
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        Accept: 'application/json',
      },
    },
  )
  if (!adminResp.ok) {
    return { ok: false, status: 403 }
  }
  const rows = (await adminResp.json()) as Array<{ id: string; role: string | null }>
  if (!Array.isArray(rows) || rows.length === 0) {
    return { ok: false, status: 403 }
  }

  return { ok: true, user, role: rows[0].role ?? null }
}
