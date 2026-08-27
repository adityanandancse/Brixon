import { useEffect, useState } from 'react'
import { supabase } from './supabase'

/**
 * The buyer's access state, mirroring brixon_buyers.status:
 *  - active    → browse + order
 *  - view_only → browse, cannot order
 *  - invited   → browse, cannot order (until activated)
 *  - suspended → no access at all (data RPCs are blocked server-side)
 */
export type BuyerAccess = 'active' | 'view_only' | 'invited' | 'suspended'

/**
 * The signed-in buyer's own access status, read via brixon_buyer_status_now().
 * `status` is null while loading or if the read fails — callers treat that as
 * "unknown" and stay optimistic (the server enforces access regardless).
 *
 * Pass enabled=false when the viewer isn't a buyer (e.g. an admin), to skip the
 * call entirely.
 */
export function useBuyerAccess(enabled = true): {
  status: BuyerAccess | null
  loading: boolean
} {
  const [status, setStatus] = useState<BuyerAccess | null>(null)
  const [loading, setLoading] = useState(enabled)

  useEffect(() => {
    if (!enabled) {
      setStatus(null)
      setLoading(false)
      return
    }
    let active = true
    setLoading(true)
    void supabase.rpc('brixon_buyer_status_now').then(({ data, error }) => {
      if (!active) return
      if (!error && typeof data === 'string') {
        setStatus(data as BuyerAccess)
      }
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [enabled])

  return { status, loading }
}

/**
 * Whether the buyer may place a direct order for priced items. Unknown (null,
 * still loading) stays optimistic; only a resolved view_only/invited/suspended
 * blocks ordering.
 */
export function canOrder(status: BuyerAccess | null): boolean {
  return status === null || status === 'active'
}

/** True once we positively know ordering is blocked — drives the calm note. */
export function orderingBlocked(status: BuyerAccess | null): boolean {
  return status === 'view_only' || status === 'invited' || status === 'suspended'
}

/** The calm line shown wherever an order action is hidden for this buyer. */
export const ORDER_BLOCKED_NOTE =
  'Ordering isn’t enabled for your account yet — please contact us.'
