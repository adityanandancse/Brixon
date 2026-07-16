import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useAuth } from './auth'
import { navigateToPath } from './nav'

/**
 * Gate for buyer-only routes.
 *
 * - Not signed in            → /login
 * - Signed in, but an admin  → /admin (their console)
 * - Signed in, blocked/none  → /login (sign-in explains why)
 * - Active buyer             → render the route
 *
 * Redirects run in an effect (post-hydration) so SSR and the first client
 * render agree; until the identity resolves we show a quiet placeholder.
 */
export default function RequireBuyer({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const { loading, user, identity } = useAuth()

  useEffect(() => {
    if (loading) return
    if (!user) {
      void navigate({ to: '/login' })
      return
    }
    if (identity && identity.kind !== 'buyer') {
      if (identity.kind === 'admin') {
        navigateToPath(navigate, '/admin')
      } else {
        void navigate({ to: '/login' })
      }
    }
  }, [loading, user, identity, navigate])

  if (loading || !user || identity?.kind !== 'buyer') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper">
        <span className="font-mono text-xs uppercase tracking-widest text-thread">
          Loading…
        </span>
      </div>
    )
  }

  return <>{children}</>
}
