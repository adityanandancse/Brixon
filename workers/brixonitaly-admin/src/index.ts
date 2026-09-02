import { Hono } from 'hono'
import { corsHeaders } from '../../shared/cors'
import { verifyAdmin } from '../../shared/auth'
import { adminFetch } from '../../shared/supabase'

type Env = {
  SUPABASE_URL: string
  SUPABASE_ANON_KEY: string
  SUPABASE_SERVICE_ROLE_KEY: string
  RESEND_API_KEY: string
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
// Invite via generate_link + Resend (Option A)
//
// The Supabase auto-send invite (/auth/v1/invite) renders an EMPTY
// {{ .TokenHash }} in its email template, producing a broken link. Instead we
// ask the Admin API to MINT the link and read its real hashed_token, then build
// the URL ourselves and email it via Resend — exactly like the notify Worker.
//
// The frontend /accept-invite page reads token_hash from the QUERY STRING (it
// ignores URL fragments) and calls verifyOtp, so the token_hash MUST be a query
// param on the link we build.
// -------------------------------------------------------------

type InviteLinkResult =
  | { ok: true; url: string; userId: string | null; existing: boolean }
  | { ok: false; detail: string }

// Shape of the fields we read from POST /auth/v1/admin/generate_link. The
// endpoint returns the affected auth user's fields (incl. id) alongside the
// link fields (hashed_token, action_link, ...).
type GenerateLinkResponse = { id?: string; hashed_token?: string }

async function generateLink(
  env: Env,
  type: 'invite' | 'recovery',
  email: string,
  redirectTo: string,
  data?: Record<string, unknown>,
): Promise<Response> {
  const options: Record<string, unknown> = { redirect_to: redirectTo }
  if (data) options.data = data
  return adminFetch(env, '/auth/v1/admin/generate_link', {
    method: 'POST',
    body: JSON.stringify({ type, email, options }),
  })
}

// Mint an invite link for `email`, creating the auth user if new. If the address
// is already registered (type:'invite' rejects existing users), fall back to a
// recovery link so they can still reach the app. `data` becomes user metadata
// for a freshly-created user. Returns the ready-to-email URL plus the user id.
async function generateInviteLink(
  env: Env,
  email: string,
  appUrl: string,
  data?: Record<string, unknown>,
): Promise<InviteLinkResult> {
  const redirectTo = `${appUrl}/accept-invite`

  const inviteResp = await generateLink(env, 'invite', email, redirectTo, data)

  if (inviteResp.ok) {
    const parsed = (await inviteResp.json()) as GenerateLinkResponse
    const hashedToken =
      typeof parsed.hashed_token === 'string' ? parsed.hashed_token : ''
    if (!hashedToken) {
      return { ok: false, detail: 'generate_link returned no hashed_token' }
    }
    const url = `${appUrl}/accept-invite?token_hash=${encodeURIComponent(
      hashedToken,
    )}&type=invite`
    return {
      ok: true,
      url,
      userId: typeof parsed.id === 'string' ? parsed.id : null,
      existing: false,
    }
  }

  // Already-registered address: type:'invite' fails, so mint a recovery link.
  // The link carries type=recovery (see the /accept-invite caveat noted in the
  // change report — the page currently hardcodes type:'invite' in verifyOtp).
  const detail = await errorSnippet(inviteResp)
  const looksLikeExists =
    inviteResp.status >= 400 &&
    inviteResp.status < 500 &&
    /already|registered|exists/i.test(detail)
  if (!looksLikeExists) {
    return { ok: false, detail }
  }

  const recoverResp = await generateLink(env, 'recovery', email, redirectTo)
  if (!recoverResp.ok) {
    return { ok: false, detail: await errorSnippet(recoverResp) }
  }
  const parsed = (await recoverResp.json()) as GenerateLinkResponse
  const hashedToken =
    typeof parsed.hashed_token === 'string' ? parsed.hashed_token : ''
  if (!hashedToken) {
    return { ok: false, detail: 'recovery generate_link returned no hashed_token' }
  }
  const url = `${appUrl}/accept-invite?token_hash=${encodeURIComponent(
    hashedToken,
  )}&type=recovery`
  return {
    ok: true,
    url,
    userId: typeof parsed.id === 'string' ? parsed.id : null,
    existing: true,
  }
}

// Send the branded invite email via Resend. Mirrors the notify Worker's sender
// (same endpoint, headers, and from address). Returns true on success.
async function sendInviteEmail(
  env: Env,
  to: string,
  inviteUrl: string,
  intro: string,
): Promise<boolean> {
  const resp = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: 'Brixon <noreply@brixonitaly.com>',
      to,
      subject: "You're invited to Brixon",
      html: renderInviteEmail(inviteUrl, intro),
    }),
  })
  return resp.ok
}

function renderInviteEmail(inviteUrl: string, intro: string): string {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>You're invited to Brixon</title>
</head>
<body style="margin:0;padding:0;background:#EEEAE0;font-family:Georgia,'Times New Roman',serif;color:#1B1A17;">
  <div style="max-width:520px;margin:0 auto;padding:32px 24px;">
    <div style="background:#FBFAF6;border:1px solid #E0DACB;border-radius:14px;padding:36px 28px;">
      <h2 style="font-size:30px;font-weight:500;margin:0 0 24px;">Brixon<span style="color:#2C3C63;">.</span></h2>
      <h1 style="font-size:20px;font-weight:500;margin:0 0 12px;">You've been invited</h1>
      <p style="font-size:14px;color:#54514A;line-height:1.6;margin:0 0 24px;">${intro}</p>
      <a href="${inviteUrl}" style="display:inline-block;background:#2C3C63;color:#ffffff;text-decoration:none;padding:12px 26px;border-radius:10px;font-weight:600;font-size:14px;">Accept invitation</a>
    </div>
    <p style="text-align:center;font-size:11px;letter-spacing:0.06em;text-transform:uppercase;color:#9A9183;padding:24px 0;">If you weren't expecting this, you can ignore this email.</p>
  </div>
</body>
</html>`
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

  // 1. Mint a real invite link (creates the auth user if new) and email it
  //    ourselves via Resend. generate_link returns a populated hashed_token,
  //    unlike the /auth/v1/invite auto-send whose template renders an empty
  //    {{ .TokenHash }}. The party details ride along as user metadata for a
  //    freshly-created user; the link lands them on /accept-invite.
  const appUrl = c.env.APP_URL ?? 'https://app.brixonitaly.com'

  const link = await generateInviteLink(c.env, email, appUrl, {
    fto_party_no: ftoPartyNo,
    party_name: partyName,
  })
  if (!link.ok) {
    return c.json({ error: 'invite_failed', detail: link.detail }, 502)
  }
  const invitedExisting = link.existing

  // generate_link returns the affected user's id; fall back to a lookup only if
  // it's somehow absent, so we can still (re)link the buyer row.
  let authUserId = link.userId
  if (!authUserId) {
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
  }
  if (!authUserId) {
    return c.json({ error: 'auth_user_missing_id' }, 502)
  }

  // 2. Send the branded invite email. If it fails, stop — no false success.
  const emailSent = await sendInviteEmail(
    c.env,
    email,
    link.url,
    'The Brixon desk has invited you to access the fabric catalogue. Tap below to set your password and sign in.',
  )
  if (!emailSent) {
    return c.json({ error: 'invite_email_failed', invited_existing: invitedExisting }, 502)
  }

  // 3. Upsert the buyer row linked to the (new or existing) auth user, so a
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

  return c.json({
    ok: true,
    buyer_id: buyerId,
    invited_existing: invitedExisting,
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

  // 1. Mint a real invite link (creates the auth user if new) and email it
  //    ourselves via Resend — same as POST /invite. They land on /accept-invite
  //    to set a password. The display name rides along as user metadata.
  const appUrl = c.env.APP_URL ?? 'https://app.brixonitaly.com'

  const link = await generateInviteLink(c.env, email, appUrl, { name })
  if (!link.ok) {
    return c.json({ error: 'invite_failed', detail: link.detail }, 502)
  }
  const invitedExisting = link.existing

  let authUserId = link.userId
  if (!authUserId) {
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
  }
  if (!authUserId) {
    return c.json({ error: 'auth_user_missing_id' }, 502)
  }

  // 2. Send the branded invite email. If it fails, stop — no false success.
  const emailSent = await sendInviteEmail(
    c.env,
    email,
    link.url,
    'The Brixon admin desk has invited you to the staff console. Tap below to set your password and sign in.',
  )
  if (!emailSent) {
    return c.json({ error: 'invite_email_failed', invited_existing: invitedExisting }, 502)
  }

  // 3. Upsert the admin row keyed on id = the auth user id, so a re-invite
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

  return c.json({
    ok: true,
    admin_id: adminId,
    invited_existing: invitedExisting,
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
