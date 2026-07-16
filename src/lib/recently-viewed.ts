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

const KEY = 'brixon.recently-viewed'
const MAX = 10

/** Read the recently-viewed list, newest first. Safe on the server (returns []). */
export async function readRecentlyViewed(): Promise<RecentArticle[]> {
  try {
    const raw = await authStorage.getItem(KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isRecentArticle).slice(0, MAX)
  } catch {
    return []
  }
}

/**
 * Record that an article was opened. Moves it to the front, de-duplicates by
 * article number, and caps the list at {@link MAX}. Article detail (Part 2)
 * calls this on view.
 */
export async function pushRecentlyViewed(article: RecentArticle): Promise<void> {
  const current = await readRecentlyViewed()
  const next = [
    article,
    ...current.filter((a) => a.articleNo !== article.articleNo),
  ].slice(0, MAX)
  await authStorage.setItem(KEY, JSON.stringify(next))
}

function isRecentArticle(value: unknown): value is RecentArticle {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    typeof v.articleNo === 'string' &&
    typeof v.name === 'string' &&
    typeof v.totalMetres === 'number' &&
    (v.status === 'in_stock' || v.status === 'low' || v.status === 'out')
  )
}

/** Hook wrapper: reads the list once on mount. */
export function useRecentlyViewed(): { items: RecentArticle[]; loading: boolean } {
  const [items, setItems] = useState<RecentArticle[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    void readRecentlyViewed().then((list) => {
      if (!active) return
      setItems(list)
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [])

  return { items, loading }
}
