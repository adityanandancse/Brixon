/**
 * Turn a raw scanned barcode/QR payload into an article number suitable for
 * `navigate({ to: '/article/$id', params: { id } })`.
 *
 * Article tags may encode either the bare article number ("BX-1234") or a
 * deep-link URL that contains it (".../article/BX-1234?utm=tag"). We pull the
 * id out of a `/article/<id>` URL when present; otherwise we use the trimmed
 * raw string. Robust-but-simple: when in doubt, return the trimmed input.
 */
export function articleIdFromScan(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''

  // Looks like a URL / path containing /article/<id> — extract the id segment.
  const match = trimmed.match(/\/article\/([^/?#]+)/i)
  if (match?.[1]) {
    try {
      return decodeURIComponent(match[1]).trim()
    } catch {
      return match[1].trim()
    }
  }

  return trimmed
}
