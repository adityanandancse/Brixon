import { Hono } from 'hono'
import { verifyHmac } from '../../shared/hmac'
import { adminFetch } from '../../shared/supabase'

type Env = {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY: string
  RESEND_API_KEY: string
  NOTIFY_HMAC_SECRET: string
}

// Shape returned by the PostgREST embedded join below.
type SubscriptionRow = {
  article_no: string
  buyer_id: string
  brixon_buyers: {
    contact_email: string | null
    party_name: string | null
    status: string | null
  } | null
}

const app = new Hono<{ Bindings: Env }>()

// -------------------------------------------------------------
// GET /health — liveness, no auth.
// -------------------------------------------------------------
app.get('/health', (c) => c.json({ ok: true }))

// -------------------------------------------------------------
// POST /back-in-stock
// Requires an X-Signature HMAC over the raw request body.
// Body: { article_no }
// Emails every active subscriber for that article, then marks them notified.
// -------------------------------------------------------------
app.post('/back-in-stock', async (c) => {
  const signature = c.req.header('X-Signature')
  const timestamp = c.req.header('X-Timestamp')
  if (!signature || !timestamp) {
    return c.json({ error: 'missing_signature' }, 401)
  }

  // Read the raw body first so the signature is verified against exact bytes.
  const rawBody = await c.req.text()

  // Replay protection: the timestamp is a unix epoch (seconds) and must be
  // recent. Allow a little clock skew into the future, cap age at 5 minutes.
  const ts = Number.parseInt(timestamp, 10)
  if (!Number.isInteger(ts) || String(ts) !== timestamp.trim()) {
    return c.json({ error: 'invalid_timestamp' }, 401)
  }
  const nowSec = Math.floor(Date.now() / 1000)
  const age = nowSec - ts
  if (age > 300 || age < -60) {
    return c.json({ error: 'stale_request' }, 401)
  }

  // Bind the signature to the timestamp so a captured body can't be replayed
  // with a fresh timestamp: sign over "<timestamp>.<rawBody>".
  const signed = `${timestamp}.${rawBody}`
  const valid = await verifyHmac(signed, signature, c.env.NOTIFY_HMAC_SECRET)
  if (!valid) return c.json({ error: 'invalid_signature' }, 401)

  let payload: { article_no?: unknown }
  try {
    payload = JSON.parse(rawBody)
  } catch {
    return c.json({ error: 'invalid_json' }, 400)
  }
  const articleNo = typeof payload.article_no === 'string' ? payload.article_no.trim() : ''
  if (!articleNo) return c.json({ error: 'article_no required' }, 400)

  // Pull subscriptions not yet notified, with buyer contact info embedded.
  const subsResp = await adminFetch(
    c.env,
    `/rest/v1/brixon_notify_subscriptions?article_no=eq.${encodeURIComponent(articleNo)}` +
      `&notified_at=is.null` +
      `&select=article_no,buyer_id,brixon_buyers(contact_email,party_name,status)`,
    { method: 'GET' },
  )
  if (!subsResp.ok) {
    return c.json({ error: 'subscription_lookup_failed' }, 502)
  }
  const subs = (await subsResp.json()) as SubscriptionRow[]

  const recipients = subs.filter(
    (s) =>
      s.brixon_buyers &&
      s.brixon_buyers.status === 'active' &&
      !!s.brixon_buyers.contact_email,
  )

  // Nothing to do — do not call Resend at all.
  if (recipients.length === 0) {
    return c.json({ notified: 0 })
  }

  let notified = 0
  const notifiedBuyerIds: string[] = []
  for (const sub of recipients) {
    const email = sub.brixon_buyers!.contact_email as string
    const name = sub.brixon_buyers!.party_name ?? ''
    const sent = await sendBackInStockEmail(c.env, email, name, articleNo)
    if (sent) {
      notified++
      notifiedBuyerIds.push(sub.buyer_id)
    }
  }

  // Mark the subscriptions we successfully emailed. Rows are identified by
  // (article_no, buyer_id) since the select no longer returns the row id.
  if (notifiedBuyerIds.length > 0) {
    const buyerList = notifiedBuyerIds
      .map((id) => `"${encodeURIComponent(id)}"`)
      .join(',')
    await adminFetch(
      c.env,
      `/rest/v1/brixon_notify_subscriptions` +
        `?article_no=eq.${encodeURIComponent(articleNo)}` +
        `&buyer_id=in.(${buyerList})`,
      {
        method: 'PATCH',
        body: JSON.stringify({ notified_at: new Date().toISOString() }),
      },
    )
  }

  return c.json({ notified })
})

// -------------------------------------------------------------
// Resend email sender. Returns true on success, false on failure.
// -------------------------------------------------------------
async function sendBackInStockEmail(
  env: Env,
  to: string,
  name: string,
  articleNo: string,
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
      subject: `Article ${articleNo} is back in stock`,
      html: renderEmail(name, articleNo),
    }),
  })
  return resp.ok
}

function renderEmail(name: string, articleNo: string): string {
  const firstName = name.trim().split(/\s+/)[0] || 'there'
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Back in stock</title>
</head>
<body style="margin:0;padding:0;background:#EEEAE0;font-family:Georgia,'Times New Roman',serif;color:#1B1A17;">
  <div style="max-width:520px;margin:0 auto;padding:32px 24px;">
    <div style="background:#FBFAF6;border:1px solid #E0DACB;border-radius:14px;padding:36px 28px;">
      <h2 style="font-size:30px;font-weight:500;margin:0 0 24px;">Brixon<span style="color:#2C3C63;">.</span></h2>
      <h1 style="font-size:20px;font-weight:500;margin:0 0 12px;">Back in stock</h1>
      <p style="font-size:14px;color:#54514A;line-height:1.6;margin:0 0 16px;">Hi ${firstName}, article <b>${articleNo}</b> is available again.</p>
      <p style="font-size:14px;color:#54514A;line-height:1.6;margin:0 0 24px;">You asked to be notified when it came back. Open the Brixon app to place your order.</p>
      <a href="https://app.brixonitaly.com" style="display:inline-block;background:#2C3C63;color:#ffffff;text-decoration:none;padding:12px 26px;border-radius:10px;font-weight:600;font-size:14px;">Open Brixon</a>
    </div>
    <p style="text-align:center;font-size:11px;letter-spacing:0.06em;text-transform:uppercase;color:#9A9183;padding:24px 0;">Brixon</p>
  </div>
</body>
</html>`
}

app.notFound((c) => c.json({ error: 'not_found' }, 404))
app.onError((err, c) => c.json({ error: 'unhandled', detail: err.message }, 500))

export default app

