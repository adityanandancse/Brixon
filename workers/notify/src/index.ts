import { Hono } from 'hono'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

type Env = {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
  WORKER_SECRET: string
  RESEND_API_KEY: string
  RESEND_FROM_EMAIL: string
  RESEND_FROM_NAME: string
  APP_URL: string
}

type Variables = {
  supabase: SupabaseClient
}

type TriggerPayload = {
  event: 'stock_replenished'
  article_no: string
  previous_stock: number
  new_stock: number
  fired_at: string
}

const app = new Hono<{ Bindings: Env; Variables: Variables }>()

// -------------------------------------------------------------
// Public: /health
// -------------------------------------------------------------
app.get('/health', (c) =>
  c.json({ ok: true, worker: 'brixon-notify', time: new Date().toISOString() }),
)

// -------------------------------------------------------------
// HMAC verification for all other routes
// -------------------------------------------------------------
async function verifyHmac(secret: string, body: string, signature: string): Promise<boolean> {
  const encoder = new TextEncoder()
  const keyData = encoder.encode(secret)
  const key = await crypto.subtle.importKey(
    'raw',
    keyData,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const bodyData = encoder.encode(body)
  const computed = await crypto.subtle.sign('HMAC', key, bodyData)
  const computedHex = Array.from(new Uint8Array(computed))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')

  if (computedHex.length !== signature.length) return false
  let mismatch = 0
  for (let i = 0; i < computedHex.length; i++) {
    mismatch |= computedHex.charCodeAt(i) ^ signature.charCodeAt(i)
  }
  return mismatch === 0
}

app.use('*', async (c, next) => {
  if (c.req.method === 'OPTIONS') return next()
  if (c.req.path === '/health') return next()

  const signature = c.req.header('X-Brixon-Signature')
  if (!signature) return c.json({ error: 'Missing signature' }, 401)

  const rawBody = await c.req.text()
  const valid = await verifyHmac(c.env.WORKER_SECRET, rawBody, signature)
  if (!valid) return c.json({ error: 'Invalid signature' }, 401)

  ;(c.req as unknown as { _cachedBody: string })._cachedBody = rawBody

  const supabase = createClient(c.env.SUPABASE_URL, c.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  c.set('supabase', supabase)
  await next()
})

// -------------------------------------------------------------
// POST /stock-replenished
// Body: { event, article_no, previous_stock, new_stock, fired_at }
// -------------------------------------------------------------
app.post('/stock-replenished', async (c) => {
  const supabase = c.get('supabase')

  let payload: TriggerPayload
  try {
    const raw = (c.req as unknown as { _cachedBody: string })._cachedBody
    payload = JSON.parse(raw) as TriggerPayload
  } catch {
    return c.json({ error: 'Invalid JSON' }, 400)
  }

  if (payload.event !== 'stock_replenished' || !payload.article_no) {
    return c.json({ error: 'Malformed payload' }, 400)
  }

  const { data: article } = await supabase
    .from('brixon_article_stock')
    .select('article_no, item, brand, total_meters')
    .eq('article_no', payload.article_no)
    .maybeSingle()

  if (!article) {
    return c.json({ ok: true, skipped: 'article_not_in_brixon_catalog' })
  }

  const { data: subs, error: subsErr } = await supabase
    .from('brixon_notify_subscriptions')
    .select('id, buyer_id, article_no, brixon_buyers!inner(email, name, status)')
    .eq('article_no', payload.article_no)
    .eq('active', true)
    .is('notified_at', null)

  if (subsErr) {
    return c.json({ error: `Subscription lookup failed: ${subsErr.message}` }, 500)
  }

  type SubRow = {
    id: string
    buyer_id: string
    article_no: string
    brixon_buyers: { email: string; name: string; status: string }
  }
  const activeSubs = (subs as unknown as SubRow[] | null)?.filter(
    (s) => s.brixon_buyers.status === 'active',
  ) ?? []

  if (activeSubs.length === 0) {
    return c.json({ ok: true, sent: 0, note: 'no active subscribers' })
  }

  let sentCount = 0
  const failures: Array<{ buyer_id: string; error: string }> = []

  for (const sub of activeSubs) {
    try {
      await sendEmail(c.env, sub.brixon_buyers.email, sub.brixon_buyers.name, article, payload.new_stock)
      await supabase
        .from('brixon_notify_subscriptions')
        .update({ notified_at: new Date().toISOString() })
        .eq('id', sub.id)
      sentCount++
    } catch (err) {
      failures.push({
        buyer_id: sub.buyer_id,
        error: err instanceof Error ? err.message : 'unknown',
      })
    }
  }

  return c.json({
    ok: true,
    article_no: payload.article_no,
    subscribers_matched: activeSubs.length,
    sent: sentCount,
    failures,
  })
})

// -------------------------------------------------------------
// Email sender
// -------------------------------------------------------------
async function sendEmail(
  env: Env,
  to: string,
  name: string,
  article: { article_no: string; item: string; total_meters: number },
  newStock: number,
): Promise<void> {
  const html = renderEmail(env.APP_URL, name, article, newStock)

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: `${env.RESEND_FROM_NAME} <${env.RESEND_FROM_EMAIL}>`,
      to,
      subject: `${article.item} · Article ${article.article_no} is back in stock`,
      html,
    }),
  })

  if (!response.ok) {
    const text = await response.text()
    throw new Error(`Resend ${response.status}: ${text}`)
  }
}

function renderEmail(
  appUrl: string,
  name: string,
  article: { article_no: string; item: string; total_meters: number },
  newStock: number,
): string {
  const articleUrl = `${appUrl}/article/${encodeURIComponent(article.article_no)}`
  const firstName = name.split(' ')[0] ?? 'there'
  const stock = newStock.toFixed(1)

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Back in stock</title>
<style>
@import url('https://fonts.googleapis.com/css2?family=Fraunces:wght@500&family=Schibsted+Grotesk:wght@400;500;600&family=JetBrains+Mono:wght@500&display=swap');
body { margin:0; padding:0; background:#EEEAE0; font-family:'Schibsted Grotesk',system-ui,sans-serif; color:#1B1A17; line-height:1.5; }
.wrap { max-width:560px; margin:0 auto; padding:32px 24px; }
.card { background:#FBFAF6; border:1px solid #E0DACB; border-radius:14px; padding:36px 28px; }
.brand { font-family:'Fraunces',Georgia,serif; font-size:32px; font-weight:500; letter-spacing:0.01em; margin:0 0 4px; }
.brand-dot { color:#2C3C63; }
.eyebrow { font-family:'JetBrains Mono',monospace; font-size:10px; letter-spacing:0.14em; text-transform:uppercase; color:#9A9183; margin:0 0 32px; }
h1 { font-family:'Fraunces',Georgia,serif; font-size:22px; font-weight:500; margin:0 0 12px; }
p { font-size:14px; color:#54514A; margin:0 0 16px; }
.stock-box { background:#E7EAF2; border-radius:8px; padding:16px; margin:16px 0; text-align:center; font-family:'JetBrains Mono',monospace; }
.stock-num { font-size:24px; font-weight:600; color:#1E2B49; }
.cta { display:inline-block; background:#2C3C63; color:#ffffff !important; text-decoration:none; padding:14px 28px; border-radius:12px; font-weight:600; font-size:14px; margin:16px 0; }
.caveat { font-family:'JetBrains Mono',monospace; font-size:11px; color:#9A9183; margin-top:24px; padding-top:20px; border-top:1px solid #E0DACB; }
.footer { text-align:center; font-family:'JetBrains Mono',monospace; font-size:10px; letter-spacing:0.08em; text-transform:uppercase; color:#9A9183; padding:24px 0; }
</style>
</head>
<body>
<div class="wrap">
  <div class="card">
    <h2 class="brand">Brixon<span class="brand-dot">.</span></h2>
    <p class="eyebrow">Fine Thread Overseas</p>
    <h1>${article.item} is back</h1>
    <p>Hi ${firstName}, article <b>${article.article_no}</b> has stock again.</p>
    <div class="stock-box">
      <div class="stock-num">${stock} m</div>
      <div style="font-size:10px;letter-spacing:0.1em;text-transform:uppercase;color:#9A9183;margin-top:4px;">available now</div>
    </div>
    <p><a href="${articleUrl}" class="cta">Open in Brixon</a></p>
    <p class="caveat">You subscribed to be notified about this article. Manage your alerts in the Brixon app under Saved.</p>
  </div>
  <p class="footer">Brixon · A Fine Thread Overseas brand</p>
</div>
</body>
</html>`
}

// -------------------------------------------------------------
// 404 + error fallback
// -------------------------------------------------------------
app.notFound((c) => c.json({ error: 'Not found' }, 404))
app.onError((err, c) => c.json({ error: `Unhandled: ${err.message}` }, 500))

export default app
