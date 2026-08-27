import { supabase } from './supabase'

/**
 * Client for the brixonitaly-admin Cloudflare Worker.
 *
 * Buyer *mutations* (invite / suspend / reactivate / force-reset) must go
 * through this Worker — it holds the service-role key server-side to create auth
 * users and flip buyer status, which the browser must never do directly. Every
 * call is authorised with the current admin's Supabase JWT.
 *
 * The base URL is a public endpoint, not a secret.
 */
const WORKER_BASE = 'https://brixonitaly-admin.achinbindlish.workers.dev'

export interface Buyer {
  id: string
  party_name: string | null
  fto_party_no: string | null
  status: string
  contact_email: string | null
  created_at: string
}

export interface InviteInput {
  email: string
  fto_party_no: string
  party_name: string
  linked_rep_id?: string
}

async function workerFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const { data } = await supabase.auth.getSession()
  const accessToken = data.session?.access_token
  if (!accessToken) {
    throw new Error('Your session has expired. Please sign in again.')
  }

  const response = await fetch(`${WORKER_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
      ...(init?.headers ?? {}),
    },
  })

  const payload = (await response.json().catch(() => null)) as
    | (Record<string, unknown> & { error?: unknown })
    | null

  if (!response.ok) {
    // Surface the Worker's own error message when it gave one.
    const message =
      payload && typeof payload.error === 'string'
        ? payload.error
        : `Request failed (${response.status})`
    throw new Error(message)
  }

  return payload as T
}

/** List all buyers, newest first (Worker read; admin JWT required). */
export async function listBuyers(): Promise<Buyer[]> {
  const data = await workerFetch<{ buyers: Buyer[] }>('/buyers', {
    method: 'GET',
  })
  return data.buyers ?? []
}

export async function getBuyer(id: string): Promise<Buyer> {
  const data = await workerFetch<{ buyer: Buyer }>(
    `/buyers/${encodeURIComponent(id)}`,
    { method: 'GET' },
  )
  return data.buyer
}

export async function inviteBuyer(
  input: InviteInput,
): Promise<{ ok: boolean; buyer_id: string }> {
  return workerFetch('/invite', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export async function suspendBuyer(buyerId: string): Promise<void> {
  await workerFetch('/suspend', {
    method: 'POST',
    body: JSON.stringify({ buyer_id: buyerId }),
  })
}

export async function reactivateBuyer(buyerId: string): Promise<void> {
  await workerFetch('/reactivate', {
    method: 'POST',
    body: JSON.stringify({ buyer_id: buyerId }),
  })
}

export async function forceReset(buyerId: string): Promise<void> {
  await workerFetch('/force-reset', {
    method: 'POST',
    body: JSON.stringify({ buyer_id: buyerId }),
  })
}

/** The nine granular staff-admin permission flags. */
export interface AdminPermissionFlags {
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

export interface InviteAdminInput {
  email: string
  name: string
  permissions: AdminPermissionFlags
}

/**
 * Invite a staff admin (owner / manage_admins only, enforced Worker-side). Like
 * inviteBuyer, this creates the auth user + sends a set-password email and links
 * a brixon_admins row. The role is forced non-owner by the Worker.
 */
export async function inviteAdmin(
  input: InviteAdminInput,
): Promise<{ ok: boolean; admin_id: string; invited_existing: boolean; recovery_sent: boolean }> {
  return workerFetch('/invite-admin', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}
