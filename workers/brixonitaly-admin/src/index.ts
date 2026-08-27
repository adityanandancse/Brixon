import { Hono } from 'hono'
import { corsHeaders } from '../../shared/cors'
import { verifyAdmin } from '../../shared/auth'
import { adminFetch } from '../../shared/supabase'

type Env = {
  SUPABASE_URL: string
  SUPABASE_ANON_KEY: string
  SUPABASE_SERVICE_ROLE_KEY: string
  APP_URL?: string
}

type Variables = {
  adminUserId: string
  adminRole: string | null
}

const app = new Hono<{ Bindings: Env; Variables: Variables }>()

// -------------------------------------------------------------
// CORS: answer preflight early, and mirror the allowed origin onto every
// response.
// -------------------------------------------------------------
app.use('*', async (c, next) => {
  const origin = c.req.header('Origin')
  if (c.req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(origin) })
  }
  await next()
  for (const [key, value] of Object.entries(corsHeaders(origin))) {
    c.res.headers.set(key, value)
  }
})

// -------------------------------------------------------------
// Every route below requires a valid Supabase JWT belonging to an admin.
// -------------------------------------------------------------
app.use('*', async (c, next) => {
  const result = await verifyAdmin(c.req.raw, c.env)
  if (!result.ok) {
    const message = result.status === 401 ? 'unauthorized' : 'forbidden'
    return c.json({ error: message }, result.status)
  }
  c.set('adminUserId', result.user.id)
  c.set('adminRole', result.role)
  await next()
})

// -------------------------------------------------------------
// Helpers
// -------------------------------------------------------------
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function randomPassword(): string {
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

// Read a short, safe error snippet from a failed upstream response for
// debugging. Supabase error bodies do not contain our keys.
async function errorSnippet(resp: Response): Promise<string> {
  try {
    const text = await resp.text()
    return text.slice(0, 300)
  } catch {
    return `status ${resp.status}`
  }
}

async function setBuyerStatus(env: Env, buyerId: string, status: string): Promise<Response> {
  return adminFetch(
    env,
    `/rest/v1/brixon_buyers?id=eq.${encodeURIComponent(buyerId)}`,
    {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ status }),
    },
  )
}

// -------------------------------------------------------------
// POST /invite
// Body: { email, fto_party_no, party_name, linked_rep_id? }
// Sends the branded Supabase "Invite user" email via /auth/v1/invite, which
// also creates the auth user, then upserts a linked brixon_buyers row with
// status 'invited'. A re-invite of an existing user relinks rather than errors.
// -------------------------------------------------------------
app.post('/invite', async (c) => {
  let body: {
    email?: unknown
    fto_party_no?: unknown
    party_name?: unknown
    linked_rep_id?: unknown
  }
  try {
    body = await c.req.json()
  } catch {
    return c.json({ error: 'invalid_json' }, 400)
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const ftoPartyNo = typeof body.fto_party_no === 'string' ? body.fto_party_no.trim() : ''
  const partyName = typeof body.party_name === 'string' ? body.party_name.trim() : ''
  const linkedRepId =
    typeof body.linked_rep_id === 'string' && body.linked_rep_id.trim()
      ? body.linked_rep_id.trim()
      : null

  if (!email || !EMAIL_RE.test(email)) {
    return c.json({ error: 'valid email required' }, 400)
  }
  if (!ftoPartyNo) {
    return c.json({ error: 'fto_party_no required' }, 400)
  }
  if (!partyName) {
    return c.json({ error: 'party_name required' }, 400)
  }

  // 1. Invite the user. Unlike /auth/v1/admin/users, the invite endpoint both
  //    creates the auth user AND sends the "Invite user" email template. The
  //    redirect lands them on /accept-invite to set their password. The party
  //    details ride along as user metadata.
  const appUrl = c.env.APP_URL ?? 'https://app.brixonitaly.com'
  const redirectTo = `${appUrl}/accept-invite`

  const inviteResp = await adminFetch(
    c.env,
    `/auth/v1/invite?redirect_to=${encodeURIComponent(redirectTo)}`,
    {
      method: 'POST',
      body: JSON.stringify({
        email,
        data: { fto_party_no: ftoPartyNo, party_name: partyName },
      }),
    },
  )

  let authUserId: string | null = null
  let invitedExisting = false

  if (inviteResp.ok) {
    const invited = (await inviteResp.json()) as { id?: string }
    authUserId = typeof invited.id === 'string' ? invited.id : null
  } else {
    // If the address is already registered, recover: look up the existing auth
    // user so we can still (re)link their buyer row instead of crashing.
    const detail = await errorSnippet(inviteResp)
    const looksLikeExists =
      inviteResp.status >= 400 &&
      inviteResp.status < 500 &&
      /already|registered|exists/i.test(detail)

    if (!looksLikeExists) {
      return c.json({ error: 'invite_failed', detail }, 502)
    }

    invitedExisting = true
    const lookup = await adminFetch(
      c.env,
      `/auth/v1/admin/users?email=${encodeURIComponent(email)}`,
      { method: 'GET' },
    )
    if (lookup.ok) {
      const body = (await lookup.json()) as {
        users?: Array<{ id?: string; email?: string }>
      }
      const match = (body.users ?? []).find(
        (u) => (u.email ?? '').toLowerCase() === email,
      )
      authUserId = typeof match?.id === 'string' ? match.id : null
    }

    if (!authUserId) {
      return c.json({ error: 'user_already_exists' }, 409)
    }
  }

  if (!authUserId) {
    return c.json({ error: 'auth_user_missing_id' }, 502)
  }

  // 2. Upsert the buyer row linked to the (new or existing) auth user, so a
  //    re-invite relinks instead of creating a duplicate.
  const upsertResp = await adminFetch(
    c.env,
    '/rest/v1/brixon_buyers?on_conflict=auth_user_id',
    {
      method: 'POST',
      headers: {
        Prefer: 'return=representation,resolution=merge-duplicates',
      },
      body: JSON.stringify({
        auth_user_id: authUserId,
        contact_email: email,
        fto_party_no: ftoPartyNo,
        party_name: partyName,
        linked_rep_id: linkedRepId,
        status: 'invited',
      }),
    },
  )
  if (!upsertResp.ok) {
    return c.json({ error: 'buyer_insert_failed', detail: await errorSnippet(upsertResp) }, 502)
  }
  const rows = (await upsertResp.json()) as Array<{ id: string }>
  const buyerId = rows[0]?.id
  if (!buyerId) {
    return c.json({ error: 'buyer_id_missing' }, 502)
  }

  // 3. Make sure a usable link actually reaches the invitee.
  //    - Fresh address: /auth/v1/invite (above) already sent the branded
  //      "Invite user" email — nothing more to do.
  //    - Already-registered address: /auth/v1/invite sends NOTHING for an
  //      existing user, so without this they'd get silent nothing. Send a
  //      Supabase-managed recovery email (the same transactional mechanism
  //      /force-reset uses) so they receive a working link to set a password
  //      and reach the app. Landing on /reset-password mirrors force-reset.
  let recoverySent = false
  if (invitedExisting) {
    const recoverRedirect = `${appUrl}/reset-password`
    const recover = await adminFetch(
      c.env,
      `/auth/v1/recover?redirect_to=${encodeURIComponent(recoverRedirect)}`,
      {
        method: 'POST',
        body: JSON.stringify({ email }),
      },
    )
    if (!recover.ok) {
      // The buyer row is linked, but no link went out. Report the failure
      // honestly rather than a false success, so the admin can retry.
      return c.json(
        {
          error: 'recovery_send_failed',
          detail: await errorSnippet(recover),
          buyer_id: buyerId,
          invited_existing: true,
        },
        502,
      )
    }
    recoverySent = true
  }

  return c.json({
    ok: true,
    buyer_id: buyerId,
    invited_existing: invitedExisting,
    recovery_sent: recoverySent,
  })
})

// -------------------------------------------------------------
// POST /invite-admin
// Body: { email, name, role?, permissions: { view_reports, manage_orders,
//         manage_pricing, manage_discounts, manage_buyers, edit_billing,
//         manage_catalogue, manage_rm, manage_admins } }
// Owner/manage_admins only. Mirrors POST /invite: sends the branded Supabase
// invite email via /auth/v1/invite (which also creates the auth user), then
// upserts a linked brixon_admins row keyed on id = the auth user id. The role
// is FORCED to a non-owner value — an owner is never created here.
// -------------------------------------------------------------

// The nine granular permission flags, mapping request keys → perm_* columns.
const ADMIN_PERMISSION_KEYS = [
  'view_reports',
  'manage_orders',
  'manage_pricing',
  'manage_discounts',
  'manage_buyers',
  'edit_billing',
  'manage_catalogue',
  'manage_rm',
  'manage_admins',
] as const

app.post('/invite-admin', async (c) => {
  // Gate: only an owner or an admin with perm_manage_admins may create staff.
  const adminUserId = c.get('adminUserId')
  const gateResp = await adminFetch(
    c.env,
    `/rest/v1/brixon_admins?id=eq.${encodeURIComponent(adminUserId)}&select=role,perm_manage_admins`,
    { method: 'GET' },
  )
  if (!gateResp.ok) {
    return c.json({ error: 'permission_check_failed', detail: await errorSnippet(gateResp) }, 502)
  }
  const gateRows = (await gateResp.json()) as Array<{
    role: string | null
    perm_manage_admins: boolean | null
  }>
  const caller = gateRows[0]
  const callerCanManage =
    caller && (caller.role === 'owner' || caller.perm_manage_admins === true)
  if (!callerCanManage) {
    return c.json({ error: 'forbidden' }, 403)
  }

  let body: {
    email?: unknown
    name?: unknown
    role?: unknown
    permissions?: unknown
  }
  try {
    body = await c.req.json()
  } catch {
    return c.json({ error: 'invalid_json' }, 400)
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const name = typeof body.name === 'string' ? body.name.trim() : ''

  if (!email || !EMAIL_RE.test(email)) {
    return c.json({ error: 'valid email required' }, 400)
  }
  if (!name) {
    return c.json({ error: 'name required' }, 400)
  }

  // Never create an owner here: honour a provided non-owner role, else default
  // to 'sales_desk'. An explicit 'owner' is coerced away.
  const rawRole = typeof body.role === 'string' ? body.role.trim() : ''
  const role = rawRole && rawRole !== 'owner' ? rawRole : 'sales_desk'

  // Coerce the permission set into strict booleans (missing → false).
  const permsInput = (body.permissions ?? {}) as Record<string, unknown>
  const permColumns: Record<string, boolean> = {}
  for (const key of ADMIN_PERMISSION_KEYS) {
    permColumns[`perm_${key}`] = Boolean(permsInput[key])
  }

  // 1. Invite the user — creates the auth user AND sends the branded invite
  //    email. They land on /reset-password to set a password. The display name
  //    rides along as user metadata.
  const appUrl = c.env.APP_URL ?? 'https://app.brixonitaly.com'
  const redirectTo = `${appUrl}/reset-password`

  const inviteResp = await adminFetch(
    c.env,
    `/auth/v1/invite?redirect_to=${encodeURIComponent(redirectTo)}`,
    {
      method: 'POST',
      body: JSON.stringify({ email, data: { name } }),
    },
  )

  let authUserId: string | null = null
  let invitedExisting = false

  if (inviteResp.ok) {
    const invited = (await inviteResp.json()) as { id?: string }
    authUserId = typeof invited.id === 'string' ? invited.id : null
  } else {
    // Already-registered address: look up the existing auth user so we can
    // still (re)link their admin row instead of crashing.
    const detail = await errorSnippet(inviteResp)
    const looksLikeExists =
      inviteResp.status >= 400 &&
      inviteResp.status < 500 &&
      /already|registered|exists/i.test(detail)

    if (!looksLikeExists) {
      return c.json({ error: 'invite_failed', detail }, 502)
    }

    invitedExisting = true
    const lookup = await adminFetch(
      c.env,
      `/auth/v1/admin/users?email=${encodeURIComponent(email)}`,
      { method: 'GET' },
    )
    if (lookup.ok) {
      const lookupBody = (await lookup.json()) as {
        users?: Array<{ id?: string; email?: string }>
      }
      const match = (lookupBody.users ?? []).find(
        (u) => (u.email ?? '').toLowerCase() === email,
      )
      authUserId = typeof match?.id === 'string' ? match.id : null
    }

    if (!authUserId) {
      return c.json({ error: 'user_already_exists' }, 409)
    }
  }

  if (!authUserId) {
    return c.json({ error: 'auth_user_missing_id' }, 502)
  }

  // 2. Upsert the admin row keyed on id = the auth user id, so a re-invite
  //    relinks instead of creating a duplicate.
  const upsertResp = await adminFetch(
    c.env,
    '/rest/v1/brixon_admins?on_conflict=id',
    {
      method: 'POST',
      headers: {
        Prefer: 'return=representation,resolution=merge-duplicates',
      },
      body: JSON.stringify({
        id: authUserId,
        email,
        name,
        role,
        ...permColumns,
      }),
    },
  )
  if (!upsertResp.ok) {
    return c.json({ error: 'admin_insert_failed', detail: await errorSnippet(upsertResp) }, 502)
  }
  const rows = (await upsertResp.json()) as Array<{ id: string }>
  const adminId = rows[0]?.id
  if (!adminId) {
    return c.json({ error: 'admin_id_missing' }, 502)
  }

  // 3. Make sure a usable link actually reaches the invitee.
  //    - Fresh address: /auth/v1/invite already sent the branded email.
  //    - Already-registered address: /auth/v1/invite sends NOTHING for an
  //      existing user, so send a Supabase-managed recovery email (the same
  //      mechanism /force-reset uses) landing on /reset-password.
  let recoverySent = false
  if (invitedExisting) {
    const recoverRedirect = `${appUrl}/reset-password`
    const recover = await adminFetch(
      c.env,
      `/auth/v1/recover?redirect_to=${encodeURIComponent(recoverRedirect)}`,
      {
        method: 'POST',
        body: JSON.stringify({ email }),
      },
    )
    if (!recover.ok) {
      return c.json(
        {
          error: 'recovery_send_failed',
          detail: await errorSnippet(recover),
          admin_id: adminId,
          invited_existing: true,
        },
        502,
      )
    }
    recoverySent = true
  }

  return c.json({
    ok: true,
    admin_id: adminId,
    invited_existing: invitedExisting,
    recovery_sent: recoverySent,
  })
})

// -------------------------------------------------------------
// POST /suspend  — Body: { buyer_id }
// -------------------------------------------------------------
app.post('/suspend', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { buyer_id?: unknown }
  const buyerId = typeof body.buyer_id === 'string' ? body.buyer_id.trim() : ''
  if (!buyerId) return c.json({ error: 'buyer_id required' }, 400)

  const resp = await setBuyerStatus(c.env, buyerId, 'suspended')
  if (!resp.ok) return c.json({ error: 'update_failed', detail: await errorSnippet(resp) }, 502)
  const rows = (await resp.json()) as unknown[]
  if (!rows.length) return c.json({ error: 'buyer_not_found' }, 404)

  return c.json({ ok: true, buyer_id: buyerId, status: 'suspended' })
})

// -------------------------------------------------------------
// POST /reactivate  — Body: { buyer_id }
// -------------------------------------------------------------
app.post('/reactivate', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { buyer_id?: unknown }
  const buyerId = typeof body.buyer_id === 'string' ? body.buyer_id.trim() : ''
  if (!buyerId) return c.json({ error: 'buyer_id required' }, 400)

  const resp = await setBuyerStatus(c.env, buyerId, 'active')
  if (!resp.ok) return c.json({ error: 'update_failed', detail: await errorSnippet(resp) }, 502)
  const rows = (await resp.json()) as unknown[]
  if (!rows.length) return c.json({ error: 'buyer_not_found' }, 404)

  return c.json({ ok: true, buyer_id: buyerId, status: 'active' })
})

// -------------------------------------------------------------
// POST /force-reset  — Body: { buyer_id }
// Looks up the buyer's email and triggers a Supabase password recovery.
// -------------------------------------------------------------
app.post('/force-reset', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { buyer_id?: unknown }
  const buyerId = typeof body.buyer_id === 'string' ? body.buyer_id.trim() : ''
  if (!buyerId) return c.json({ error: 'buyer_id required' }, 400)

  const lookup = await adminFetch(
    c.env,
    `/rest/v1/brixon_buyers?id=eq.${encodeURIComponent(buyerId)}&select=id,auth_user_id,contact_email`,
    { method: 'GET' },
  )
  if (!lookup.ok) {
    return c.json({ error: 'buyer_lookup_failed', detail: await errorSnippet(lookup) }, 502)
  }
  const rows = (await lookup.json()) as Array<{
    id: string
    auth_user_id: string | null
    contact_email: string | null
  }>
  const buyer = rows[0]
  if (!buyer) return c.json({ error: 'buyer_not_found' }, 404)
  if (!buyer.contact_email) return c.json({ error: 'buyer_has_no_email' }, 409)

  const recover = await adminFetch(c.env, '/auth/v1/recover', {
    method: 'POST',
    body: JSON.stringify({ email: buyer.contact_email }),
  })
  if (!recover.ok) {
    return c.json({ error: 'recover_failed', detail: await errorSnippet(recover) }, 502)
  }

  return c.json({ ok: true, buyer_id: buyerId })
})

// -------------------------------------------------------------
// GET /buyers  — newest first
// -------------------------------------------------------------
app.get('/buyers', async (c) => {
  const resp = await adminFetch(
    c.env,
    '/rest/v1/brixon_buyers?select=id,party_name,fto_party_no,status,contact_email,created_at&order=created_at.desc',
    { method: 'GET' },
  )
  if (!resp.ok) return c.json({ error: 'list_failed', detail: await errorSnippet(resp) }, 502)
  const buyers = (await resp.json()) as unknown[]
  return c.json({ buyers })
})

// -------------------------------------------------------------
// GET /buyers/:id  — full detail
// -------------------------------------------------------------
app.get('/buyers/:id', async (c) => {
  const id = c.req.param('id')
  const resp = await adminFetch(
    c.env,
    `/rest/v1/brixon_buyers?id=eq.${encodeURIComponent(id)}&select=*`,
    { method: 'GET' },
  )
  if (!resp.ok) return c.json({ error: 'detail_failed', detail: await errorSnippet(resp) }, 502)
  const rows = (await resp.json()) as unknown[]
  if (!rows.length) return c.json({ error: 'buyer_not_found' }, 404)
  return c.json({ buyer: rows[0] })
})

app.notFound((c) => c.json({ error: 'not_found' }, 404))
app.onError((err, c) => c.json({ error: 'unhandled', detail: err.message }, 500))

export default app
