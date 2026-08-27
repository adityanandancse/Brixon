import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useAuth } from './auth'
import { navigateToPath } from './nav'
import { useBuyerAccess } from './buyer-access'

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
  const isBuyer = identity?.kind === 'buyer'

  // The buyer's own access status. Only queried once we know they're a buyer;
  // a 'suspended' result swaps the whole screen for a calm notice rather than
  // letting the server's blocked reads render as a broken, empty catalogue.
  const { status } = useBuyerAccess(isBuyer)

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
        <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
          Loading…
        </span>
      </div>
    )
  }

  if (status === 'suspended') {
    return <SuspendedNotice />
  }

  return <>{children}</>
}

/** Shown to a suspended buyer in place of the app — calm, with a way out. */
function SuspendedNotice() {
  const navigate = useNavigate()
  const { signOut } = useAuth()

  const doSignOut = async () => {
    await signOut()
    void navigate({ to: '/login' })
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-paper px-6 text-center">
      <div className="space-y-3">
        <div className="font-mono text-[11px] uppercase tracking-[0.25em] text-out">
          Access suspended
        </div>
        <h1 className="font-fraunces text-3xl font-normal tracking-tight text-ink">
          Your access has been suspended
        </h1>
        <p className="mx-auto max-w-xs font-grotesk text-sm text-ink-soft">
          Please contact us to restore your account.
        </p>
      </div>
      <button
        type="button"
        onClick={() => void doSignOut()}
        className="font-mono text-xs uppercase tracking-[0.2em] text-indigo hover:underline"
      >
        Sign out
      </button>
    </div>
  )
}
