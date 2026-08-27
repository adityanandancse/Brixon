import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useAuth } from './auth'

/**
 * Gate for desk/admin-only routes.
 *
 * - Not signed in            → /login
 * - Signed in, but a buyer   → /catalogue (their catalogue)
 * - Signed in, blocked/none  → /login
 * - Admin                    → render the route
 *
 * Redirects run in an effect (post-hydration) so SSR and the first client
 * render agree; until the identity resolves we show a quiet placeholder.
 */
export default function RequireAdmin({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const { loading, user, identity } = useAuth()

  useEffect(() => {
    if (loading) return
    if (!user) {
      void navigate({ to: '/login' })
      return
    }
    if (identity && identity.kind !== 'admin') {
      if (identity.kind === 'buyer') {
        void navigate({ to: '/catalogue', search: {} })
      } else {
        void navigate({ to: '/login' })
      }
    }
  }, [loading, user, identity, navigate])

  if (loading || !user || identity?.kind !== 'admin') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper">
        <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
          Loading…
        </span>
      </div>
    )
  }

  return <>{children}</>
}
