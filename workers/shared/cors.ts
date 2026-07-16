// Shared CORS helpers for the Brixon Workers.
// Only the known app origins are allowed; anything else falls back to the
// production origin so the header is always well-formed.

const PROD_ORIGIN = 'https://app.brixonitaly.com'
const WORKERS_DEV_ORIGIN = 'https://brixonitaly-app.achinbindlish.workers.dev'
const LOCALHOST_RE = /^http:\/\/localhost:\d+$/
const EXACT_ALLOWED = new Set([PROD_ORIGIN, WORKERS_DEV_ORIGIN])

function resolveOrigin(origin: string | null | undefined): string {
  if (origin && EXACT_ALLOWED.has(origin)) return origin
  if (origin && LOCALHOST_RE.test(origin)) return origin
  return PROD_ORIGIN
}

export function corsHeaders(origin: string | null | undefined): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': resolveOrigin(origin),
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Signature',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

// Returns a 204 preflight response for OPTIONS requests, or null otherwise so
// the caller can continue handling the request normally.
export function handlePreflight(request: Request): Response | null {
  if (request.method !== 'OPTIONS') return null
  return new Response(null, {
    status: 204,
    headers: corsHeaders(request.headers.get('Origin')),
  })
}
