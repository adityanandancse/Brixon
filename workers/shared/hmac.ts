// HMAC-SHA256 sign/verify helpers built on Web Crypto (available in Workers).
// Signatures are hex-encoded. Verification is timing-safe: it uses
// crypto.subtle.verify, which does a constant-time comparison internally.

async function importKey(secret: string, usages: Array<'sign' | 'verify'>): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    usages,
  )
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function fromHex(hex: string): Uint8Array | null {
  const clean = hex.trim().toLowerCase()
  if (clean.length === 0 || clean.length % 2 !== 0 || !/^[0-9a-f]+$/.test(clean)) {
    return null
  }
  const out = new Uint8Array(clean.length / 2)
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

export async function signHmac(payload: string, secret: string): Promise<string> {
  const key = await importKey(secret, ['sign'])
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload))
  return toHex(signature)
}

export async function verifyHmac(
  payload: string,
  signature: string,
  secret: string,
): Promise<boolean> {
  const sigBytes = fromHex(signature)
  if (!sigBytes) return false
  const key = await importKey(secret, ['verify'])
  return crypto.subtle.verify('HMAC', key, sigBytes, new TextEncoder().encode(payload))
}
