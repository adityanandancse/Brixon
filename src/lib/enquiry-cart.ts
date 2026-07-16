import { useMemo, useSyncExternalStore } from 'react'
import { authStorage } from './storage'

/**
 * A single line in the buyer's enquiry cart.
 *
 * The firewall lives here too: a cart line carries the article number, a
 * display name, and a metre quantity — never a price, never a lot label. Those
 * stay with the desk.
 */
export interface CartItem {
  articleNo: string
  name: string
  metres: number
}

const KEY = 'brixon.enquiry-cart'
const EMPTY: CartItem[] = []

// Module-level source of truth so every mounted component — the article
// detail's "Add", a header badge, the cart page — sees the same live cart.
let cart: CartItem[] = EMPTY
let hydrated = false
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) listener()
}

function persist(next: CartItem[]): void {
  cart = next
  void authStorage.setItem(KEY, JSON.stringify(next))
  emit()
}

/** Load the persisted cart once, on the first client subscription. */
async function hydrate(): Promise<void> {
  if (hydrated) return
  hydrated = true
  try {
    const raw = await authStorage.getItem(KEY)
    if (!raw) return
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return
    const items = parsed.filter(isCartItem)
    if (items.length > 0) {
      cart = items
      emit()
    }
  } catch {
    // Corrupt storage — start from an empty cart.
  }
}

function isCartItem(value: unknown): value is CartItem {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    typeof v.articleNo === 'string' &&
    typeof v.name === 'string' &&
    typeof v.metres === 'number'
  )
}

/**
 * Add an article to the cart. Deduped by article number: adding one that's
 * already present replaces its metres (per the "deduped by article" rule).
 */
export function addItem(articleNo: string, name: string, metres: number): void {
  const exists = cart.some((i) => i.articleNo === articleNo)
  persist(
    exists
      ? cart.map((i) => (i.articleNo === articleNo ? { ...i, metres } : i))
      : [...cart, { articleNo, name, metres }],
  )
}

export function updateMetres(articleNo: string, metres: number): void {
  persist(cart.map((i) => (i.articleNo === articleNo ? { ...i, metres } : i)))
}

export function removeItem(articleNo: string): void {
  persist(cart.filter((i) => i.articleNo !== articleNo))
}

export function clearCart(): void {
  persist([])
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  void hydrate()
  return () => {
    listeners.delete(listener)
  }
}

function getSnapshot(): CartItem[] {
  return cart
}

// SSR and the first client render both start empty, so hydration (async, after
// mount) can't cause a mismatch.
function getServerSnapshot(): CartItem[] {
  return EMPTY
}

export interface EnquiryCart {
  items: CartItem[]
  articleCount: number
  totalMetres: number
  addItem: typeof addItem
  updateMetres: typeof updateMetres
  removeItem: typeof removeItem
  clear: typeof clearCart
}

export function useEnquiryCart(): EnquiryCart {
  const items = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)

  const totals = useMemo(
    () => ({
      articleCount: items.length,
      totalMetres: items.reduce((sum, i) => sum + i.metres, 0),
    }),
    [items],
  )

  return {
    items,
    articleCount: totals.articleCount,
    totalMetres: totals.totalMetres,
    addItem,
    updateMetres,
    removeItem,
    clear: clearCart,
  }
}
