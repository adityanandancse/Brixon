import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { clearRecentlyViewed } from './recently-viewed'

/**
 * Resolved account identity, determined only AFTER a user is authenticated.
 * This is the app's authorization firewall: the auth session says *who* you
 * are, the identity says *what you're allowed to be*.
 */
export type Identity =
  | { kind: 'admin'; role: string }
  | { kind: 'buyer'; buyerId: string }
  | { kind: 'blocked'; reason: 'invited' | 'suspended' }
  | { kind: 'none' }

interface AuthContextValue {
  user: User | null
  session: Session | null
  identity: Identity | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<{ error: string | null }>
  signOut: () => Promise<void>
  /** Re-run identity resolution for the current user (e.g. after invite accept). */
  resolveIdentity: (userId: string) => Promise<Identity>
}

const AuthContext = createContext<AuthContextValue | null>(null)

/**
 * Query the backend to classify the authenticated user. Admins win over
 * buyers; an inactive buyer is surfaced as `blocked` so the UI can explain why.
 */
async function resolveIdentityFor(userId: string): Promise<Identity> {
  const { data: admin } = await supabase
    .from('brixon_admins')
    .select('id, role')
    .eq('id', userId)
    .maybeSingle()

  if (admin) {
    return { kind: 'admin', role: (admin.role as string | null) ?? 'admin' }
  }

  const { data: buyer } = await supabase
    .from('brixon_buyers')
    .select('id, status')
    .eq('auth_user_id', userId)
    .maybeSingle()

  if (buyer) {
    const status = buyer.status as string | null
    if (status === 'active') {
      return { kind: 'buyer', buyerId: buyer.id as string }
    }
    if (status === 'invited' || status === 'suspended') {
      return { kind: 'blocked', reason: status }
    }
  }

  return { kind: 'none' }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [identity, setIdentity] = useState<Identity | null>(null)
  const [loading, setLoading] = useState(true)

  // Guards against stale async writes when auth state changes rapidly.
  const currentUserId = useRef<string | null>(null)

  const resolveIdentity = useCallback(async (userId: string) => {
    const result = await resolveIdentityFor(userId)
    if (currentUserId.current === userId) {
      setIdentity(result)
    }
    return result
  }, [])

  useEffect(() => {
    let active = true

    const apply = async (nextSession: Session | null) => {
      if (!active) return
      const nextUser = nextSession?.user ?? null
      currentUserId.current = nextUser?.id ?? null
      setSession(nextSession)
      setUser(nextUser)

      if (nextUser) {
        await resolveIdentity(nextUser.id)
      } else {
        setIdentity(null)
      }
      if (active) setLoading(false)
    }

    supabase.auth.getSession().then(({ data }) => {
      void apply(data.session)
    })

    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      void apply(s)
    })

    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [resolveIdentity])

  const signIn = useCallback(
    async (email: string, password: string) => {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })
      return { error: error ? error.message : null }
    },
    [],
  )

  const signOut = useCallback(async () => {
    // Capture the buyer id before identity is torn down, then wipe their
    // device-local recently-viewed so the next buyer on this device starts
    // clean. Best-effort — a storage hiccup must not block sign-out.
    const buyerId = identity?.kind === 'buyer' ? identity.buyerId : null
    await supabase.auth.signOut()
    if (buyerId) {
      try {
        await clearRecentlyViewed(buyerId)
      } catch {
        // ignore — sign-out still proceeds
      }
    }
    setIdentity(null)
  }, [identity])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      session,
      identity,
      loading,
      signIn,
      signOut,
      resolveIdentity,
    }),
    [user, session, identity, loading, signIn, signOut, resolveIdentity],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return ctx
}

/**
 * Where a resolved identity should land after auth. Buyers land on the trade
 * catalogue at /catalogue; admins land on their console. These are the app's
 * post-login destinations.
 */
export function homePathFor(identity: Identity | null): string {
  return identity?.kind === 'admin' ? '/admin' : '/catalogue'
}
