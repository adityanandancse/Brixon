import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { useAuth } from './auth'

/**
 * The granular admin permission set, as returned by the
 * `brixon_my_permissions` RPC. An owner has every flag true; a staff account
 * has only the permissions it has been granted.
 */
export interface AdminPermissions {
  is_owner: boolean
  view_reports: boolean
  manage_orders: boolean
  manage_pricing: boolean
  manage_discounts: boolean
  manage_buyers: boolean
  edit_billing: boolean
  manage_catalogue: boolean
  manage_rm: boolean
  manage_admins: boolean
}

const PERMISSION_KEYS: (keyof AdminPermissions)[] = [
  'is_owner',
  'view_reports',
  'manage_orders',
  'manage_pricing',
  'manage_discounts',
  'manage_buyers',
  'edit_billing',
  'manage_catalogue',
  'manage_rm',
  'manage_admins',
]

/** Nothing is permitted — the safe default while loading or on failure. */
export const NO_PERMISSIONS: AdminPermissions = {
  is_owner: false,
  view_reports: false,
  manage_orders: false,
  manage_pricing: false,
  manage_discounts: false,
  manage_buyers: false,
  edit_billing: false,
  manage_catalogue: false,
  manage_rm: false,
  manage_admins: false,
}

/** Everything is permitted — an owner shortcut so nothing is ever hidden. */
const ALL_PERMISSIONS: AdminPermissions = {
  is_owner: true,
  view_reports: true,
  manage_orders: true,
  manage_pricing: true,
  manage_discounts: true,
  manage_buyers: true,
  edit_billing: true,
  manage_catalogue: true,
  manage_rm: true,
  manage_admins: true,
}

/** Coerce the RPC payload into a strict boolean set; owners get everything. */
function normalize(raw: unknown): AdminPermissions {
  const row = (raw ?? {}) as Partial<Record<keyof AdminPermissions, unknown>>
  if (row.is_owner) return ALL_PERMISSIONS
  const out: AdminPermissions = { ...NO_PERMISSIONS }
  for (const key of PERMISSION_KEYS) {
    out[key] = Boolean(row[key])
  }
  return out
}

async function fetchAdminPermissions(): Promise<AdminPermissions> {
  const { data, error } = await supabase.rpc('brixon_my_permissions')
  if (error) {
    console.error('brixon_my_permissions failed', error)
    return NO_PERMISSIONS
  }
  return normalize(data)
}

/**
 * Session-scoped cache so the permission set is fetched exactly once per admin
 * (not once per component). Keyed by user id so switching accounts re-fetches.
 */
let permissionsCache: {
  userId: string
  promise: Promise<AdminPermissions>
} | null = null

export interface UseAdminPermissions extends AdminPermissions {
  /** True until the permission set has resolved. Nothing is permitted while true. */
  loading: boolean
}

/**
 * Read the current admin's permission set. The fetch runs once on first mount
 * and is cached for the session; every caller shares the same result. While it
 * loads, all flags read false so restricted sections/actions never flash.
 */
export function useAdminPermissions(): UseAdminPermissions {
  const { user } = useAuth()
  const userId = user?.id ?? null

  const [permissions, setPermissions] = useState<AdminPermissions | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!userId) {
      permissionsCache = null
      setPermissions(null)
      setLoading(false)
      return
    }

    let active = true
    setLoading(true)

    if (!permissionsCache || permissionsCache.userId !== userId) {
      permissionsCache = { userId, promise: fetchAdminPermissions() }
    }

    permissionsCache.promise.then((resolved) => {
      if (!active) return
      setPermissions(resolved)
      setLoading(false)
    })

    return () => {
      active = false
    }
  }, [userId])

  return { ...(permissions ?? NO_PERMISSIONS), loading }
}
