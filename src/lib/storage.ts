import { Preferences } from '@capacitor/preferences'

/**
 * Cross-platform storage backend for Supabase auth.
 *
 * Supabase persists the session through a small key/value store. That store
 * has to work in three environments:
 *   - the browser (localStorage)
 *   - a Capacitor native webview (@capacitor/preferences)
 *   - the server, during TanStack Start's SSR pass (no window at all)
 *
 * The interface Supabase consumes is { getItem, setItem, removeItem }, each of
 * which may return a promise — so we can back it with the async Preferences API
 * on native without changing the shape.
 */
export interface AuthStorage {
  getItem: (key: string) => Promise<string | null> | string | null
  setItem: (key: string, value: string) => Promise<void> | void
  removeItem: (key: string) => Promise<void> | void
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean
}

function isNative(): boolean {
  if (typeof window === 'undefined') return false
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor
  if (!cap) return false
  // Prefer the official check when present; fall back to mere existence.
  return typeof cap.isNativePlatform === 'function'
    ? cap.isNativePlatform()
    : true
}

export const authStorage: AuthStorage = {
  async getItem(key) {
    if (typeof window === 'undefined') return null
    if (isNative()) {
      const { value } = await Preferences.get({ key })
      return value
    }
    return window.localStorage.getItem(key)
  },

  async setItem(key, value) {
    if (typeof window === 'undefined') return
    if (isNative()) {
      await Preferences.set({ key, value })
      return
    }
    window.localStorage.setItem(key, value)
  },

  async removeItem(key) {
    if (typeof window === 'undefined') return
    if (isNative()) {
      await Preferences.remove({ key })
      return
    }
    window.localStorage.removeItem(key)
  },
}
