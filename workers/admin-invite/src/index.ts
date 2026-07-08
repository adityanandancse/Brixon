import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'

type Env = {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
  ALLOWED_ORIGIN: string
}

type AdminRow = {
  id: string
  email: string
  name: string
  role: 'owner' | 'sales_desk'
}

type Variables = {
  user: User
  admin: AdminRow
  supabase: SupabaseClient
}

const app = new Hono<{ Bindings: Env; Variables: Variables }>()

// -------------------------------------------------------------
// CORS
// -------------------------------------------------------------
app.use('*', async (c, next) => {
  const origins = c.env.ALLOWED_ORIGIN.split(',').map((s) => s.trim())
  const corsMiddleware = cors({
    origin: (origin) => (origins.includes(origin ?? '') ? origin : null),
    allowMethods: ['GET', 'POST', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
    maxAge: 600,
  })
  return corsMiddleware(c, next)
})

// -------------------------------------------------------------
// Public routes (no auth)
// -------------------------------------------------------------
app.get('/health', (c) =>
  c.json({ ok: true, worker: 'brixon-admin-invite', time: new Date().toISOString() }),
)

// -------------------------------------------------------------
// Auth middleware for everything below
// -------------------------------------------------------------
app.use('*', async (c, next) => {
  if (c.req.method === 'OPTIONS') return next()
  if (c.req.path === '/health') return next()

  const authHeader = c.req.header('Authorization')
  if (!authHeader?.startsWith('Bearer ')) {
    return c.json({ error: 'Missing authorization' }, 401)
  }
  const token = authHeader.slice('Bearer '.length)

  const supabase = createClient(c.env.SUPABASE_URL, c.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const { data: userData, error: userErr } = await supabase.auth.getUser(token)
  if (userErr || !userData?.user) {
    return c.json({ error: 'Invalid token' }, 401)
  }

  const { data: adminRow, error: adminErr } = await supabase
    .from('brixon_admins')
    .select('id, email, name, role')
    .eq('id', userData.user.id)
    .maybeSingle()

  if (adminErr) {
    return c.json({ error: `Admin lookup failed: ${adminErr.message}` }, 500)
  }
  if (!adminRow) {
    return c.json({ error: 'Not an admin' }, 403)
  }

  c.set('user', userData.user)
  c.set('admin', adminRow as AdminRow)
  c.set('supabase', supabase)
  await next()
})

// -------------------------------------------------------------
// GET /me — return the current admin
// -------------------------------------------------------------
app.get('/me', (c) => c.json({ admin: c.get('admin') }))

// -------------------------------------------------------------
// POST /invite-buyer
// Body: { email, name, company_name, fto_party_id? }
// -------------------------------------------------------------
app.post('/invite-buyer', async (c) => {
  const supabase = c.get('supabase')
  const admin = c.get('admin')

  let body: {
    email?: string
    name?: string
    company_name?: string
    fto_party_id?: string
  }
  try {
    body = await c.req.json()
  } catch {
    return c.json({ error: 'Invalid JSON' }, 400)
  }

  const email = body.email?.toLowerCase().trim()
  const name = body.name?.trim()
  const company_name = body.company_name?.trim()
  const fto_party_id = body.fto_party_id?.trim() || null

  if (!email || !name || !company_name) {
    return c.json({ error: 'Required: email, name, company_name' }, 400)
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return c.json({ error: 'Invalid email format' }, 400)
  }

  const { data: existing } = await supabase
    .from('brixon_buyers')
    .select('id, email, status')
    .eq('email', email)
    .maybeSingle()

  if (existing) {
    return c.json(
      { error: `Buyer already exists (status: ${existing.status})`, existing },
      409,
    )
  }

  const redirectTo = c.env.ALLOWED_ORIGIN.split(',')[0].trim() + '/accept-invite'
  const { data: inviteData, error: inviteErr } =
    await supabase.auth.admin.inviteUserByEmail(email, {
      data: { name, company_name, role: 'buyer' },
      redirectTo,
    })

  if (inviteErr || !inviteData?.user) {
    return c.json({ error: `Invite failed: ${inviteErr?.message ?? 'unknown'}` }, 500)
  }

  const { error: buyerErr } = await supabase.from('brixon_buyers').insert({
    id: inviteData.user.id,
    email,
    name,
    company_name,
    fto_party_id,
    status: 'invited',
    force_password_change: true,
  })

  if (buyerErr) {
    await supabase.auth.admin.deleteUser(inviteData.user.id)
    return c.json({ error: `Failed to create buyer row: ${buyerErr.message}` }, 500)
  }

  await supabase.from('brixon_session_events').insert({
    user_id: inviteData.user.id,
    event_kind: 'invite_sent',
    metadata: { invited_by: admin.id, invited_by_email: admin.email },
  })

  return c.json({
    ok: true,
    buyer: {
      id: inviteData.user.id,
      email,
      name,
      company_name,
      fto_party_id,
      status: 'invited',
    },
  })
})

// -------------------------------------------------------------
// POST /suspend-buyer
// Body: { buyer_id }
// -------------------------------------------------------------
app.post('/suspend-buyer', async (c) => {
  const supabase = c.get('supabase')
  const admin = c.get('admin')
  const body = await c.req.json().catch(() => ({}))
  const buyer_id: string | undefined = body.buyer_id
  if (!buyer_id) return c.json({ error: 'Missing buyer_id' }, 400)

  const { error } = await supabase
    .from('brixon_buyers')
    .update({ status: 'suspended', suspended_at: new Date().toISOString() })
    .eq('id', buyer_id)
  if (error) return c.json({ error: error.message }, 500)

  await supabase.auth.admin.signOut(buyer_id, 'global').catch(() => {})

  await supabase.from('brixon_session_events').insert({
    user_id: buyer_id,
    event_kind: 'account_suspended',
    metadata: { suspended_by: admin.id, suspended_by_email: admin.email },
  })

  return c.json({ ok: true })
})

// -------------------------------------------------------------
// POST /reactivate-buyer
// Body: { buyer_id }
// -------------------------------------------------------------
app.post('/reactivate-buyer', async (c) => {
  const supabase = c.get('supabase')
  const admin = c.get('admin')
  const body = await c.req.json().catch(() => ({}))
  const buyer_id: string | undefined = body.buyer_id
  if (!buyer_id) return c.json({ error: 'Missing buyer_id' }, 400)

  const { error } = await supabase
    .from('brixon_buyers')
    .update({ status: 'active', suspended_at: null })
    .eq('id', buyer_id)
  if (error) return c.json({ error: error.message }, 500)

  await supabase.from('brixon_session_events').insert({
    user_id: buyer_id,
    event_kind: 'account_reactivated',
    metadata: { reactivated_by: admin.id },
  })

  return c.json({ ok: true })
})

// -------------------------------------------------------------
// POST /force-password-reset
// Body: { buyer_id? , email? }  — at least one required
// -------------------------------------------------------------
app.post('/force-password-reset', async (c) => {
  const supabase = c.get('supabase')
  const admin = c.get('admin')
  const body = await c.req.json().catch(() => ({}))
  const buyer_id: string | undefined = body.buyer_id
  const email_input: string | undefined = body.email
  if (!buyer_id && !email_input) return c.json({ error: 'buyer_id or email required' }, 400)

  let email = email_input?.toLowerCase().trim()
  if (!email && buyer_id) {
    const { data } = await supabase
      .from('brixon_buyers')
      .select('email')
      .eq('id', buyer_id)
      .maybeSingle()
    email = data?.email
  }
  if (!email) return c.json({ error: 'Buyer not found' }, 404)

  const redirectTo = c.env.ALLOWED_ORIGIN.split(',')[0].trim() + '/reset-password'
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo })
  if (error) return c.json({ error: error.message }, 500)

  await supabase.from('brixon_session_events').insert({
    user_id: buyer_id ?? '00000000-0000-0000-0000-000000000000',
    event_kind: 'password_reset_requested',
    metadata: { forced_by: admin.id, target_email: email },
  })

  return c.json({ ok: true })
})

// -------------------------------------------------------------
// GET /buyers?status=&search=
// -------------------------------------------------------------
app.get('/buyers', async (c) => {
  const supabase = c.get('supabase')
  const status = c.req.query('status')
  const search = c.req.query('search')?.trim()

  let query = supabase
    .from('brixon_buyers')
    .select(
      'id, email, name, company_name, fto_party_id, status, invited_at, activated_at, last_active_at, suspended_at',
    )
    .order('invited_at', { ascending: false })
    .limit(200)

  if (status && ['invited', 'active', 'suspended'].includes(status)) {
    query = query.eq('status', status)
  }
  if (search) {
    const like = `%${search}%`
    query = query.or(`name.ilike.${like},email.ilike.${like},company_name.ilike.${like}`)
  }

  const { data, error } = await query
  if (error) return c.json({ error: error.message }, 500)
  return c.json({ buyers: data ?? [] })
})

// -------------------------------------------------------------
// GET /buyers/:id — full detail + recent events
// -------------------------------------------------------------
app.get('/buyers/:id', async (c) => {
  const supabase = c.get('supabase')
  const id = c.req.param('id')

  const { data: buyer, error: buyerErr } = await supabase
    .from('brixon_buyers')
    .select('*')
    .eq('id', id)
    .maybeSingle()

  if (buyerErr) return c.json({ error: buyerErr.message }, 500)
  if (!buyer) return c.json({ error: 'Buyer not found' }, 404)

  const { data: events } = await supabase
    .from('brixon_session_events')
    .select('event_kind, created_at, metadata, ip_address, user_agent')
    .eq('user_id', id)
    .order('created_at', { ascending: false })
    .limit(20)

  return c.json({ buyer, recent_events: events ?? [] })
})

// -------------------------------------------------------------
// 404 fallback
// -------------------------------------------------------------
app.notFound((c) => c.json({ error: 'Not found' }, 404))

app.onError((err, c) => {
  return c.json({ error: `Unhandled: ${err.message}` }, 500)
})

export default app
