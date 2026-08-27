import { useEffect, useState } from 'react'
import { authStorage } from './storage'
import type { StockStatus } from '../components/StatusPill'

/**
 * A recently-opened article, as it appears in the catalogue list.
 *
 * We keep a small display snapshot rather than a bare article number so the
 * home screen can render the row without a second round-trip. The data still
 * originates from the firewalled RPC at view time (Part 2 pushes it), so no
 * labels or prices ever leak in here — only the sizes-summary the desk exposes.
 */
export interface RecentArticle {
  articleNo: string
  name: string
  totalMetres: number
  status: StockStatus
  imageUrl?: string | null
}

const KEY_PREFIX = 'brixon.recently-viewed'
const MAX = 10

/**
 * The storage key is scoped to the buyer, so two buyers on the same device (or
 * one signing in after another) never share a history. Without a buyer id there
 * is no key to read or write — the callers no-op rather than fall back to a
 * shared global bucket.
 */
function keyFor(buyerId: string): string {
  return `${KEY_PREFIX}.${buyerId}`
}

/** Read the buyer's recently-viewed list, newest first. Empty when unscoped. */
export async function readRecentlyViewed(
  buyerId: string | null,
): Promise<RecentArticle[]> {
  if (!buyerId) return []
  try {
    const raw = await authStorage.getItem(keyFor(buyerId))
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isRecentArticle).slice(0, MAX)
  } catch {
    return []
  }
}

/**
 * Record that an article was opened for a given buyer. Moves it to the front,
 * de-duplicates by article number, and caps the list at {@link MAX}. No-ops
 * when there's no buyer to scope it to.
 */
export async function pushRecentlyViewed(
  buyerId: string | null,
  article: RecentArticle,
): Promise<void> {
  if (!buyerId) return
  const current = await readRecentlyViewed(buyerId)
  const next = [
    article,
    ...current.filter((a) => a.articleNo !== article.articleNo),
  ].slice(0, MAX)
  await authStorage.setItem(keyFor(buyerId), JSON.stringify(next))
}

/** Forget one buyer's recently-viewed list. No-ops when unscoped. */
export async function clearRecentlyViewed(
  buyerId: string | null,
): Promise<void> {
  if (!buyerId) return
  await authStorage.removeItem(keyFor(buyerId))
}

function isRecentArticle(value: unknown): value is RecentArticle {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    typeof v.articleNo === 'string' &&
    typeof v.name === 'string' &&
    typeof v.totalMetres === 'number' &&
    // Accept current values plus legacy 'low'/'out' from older cached entries.
    (v.status === 'in_stock' ||
      v.status === 'held' ||
      v.status === 'sold_out' ||
      v.status === 'low' ||
      v.status === 'out')
  )
}

/** Hook wrapper: reads the buyer's list on mount, and can clear it. */
export function useRecentlyViewed(buyerId: string | null): {
  items: RecentArticle[]
  loading: boolean
  clear: () => Promise<void>
} {
  const [items, setItems] = useState<RecentArticle[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    setLoading(true)
    void readRecentlyViewed(buyerId).then((list) => {
      if (!active) return
      setItems(list)
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [buyerId])

  const clear = async () => {
    await clearRecentlyViewed(buyerId)
    setItems([])
  }

  return { items, loading, clear }
}
