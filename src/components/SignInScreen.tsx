import { useEffect, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Mail } from 'lucide-react'
import AuthShell from './AuthShell'
import InputField from './InputField'
import PasswordInput from './PasswordInput'
import PrimaryButton from './PrimaryButton'
import { supabase } from '../lib/supabase'
import { homePathFor, useAuth } from '../lib/auth'

/**
 * The trade sign-in screen. Rendered publicly at both "/" and "/login" so the
 * app opens straight onto sign-in and existing /login links (invite/reset
 * emails, the native server.url) keep working.
 */
export default function SignInScreen() {
  const navigate = useNavigate()
  const { user, identity, loading, signIn, signOut, resolveIdentity } = useAuth()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // Already signed in with an allowed identity → skip the form entirely.
  useEffect(() => {
    if (loading || submitting) return
    if (user && (identity?.kind === 'admin' || identity?.kind === 'buyer')) {
      void navigate({ to: homePathFor(identity) })
    }
  }, [loading, submitting, user, identity, navigate])

  const handleSubmit = async () => {
    if (submitting) return
    setError(null)
    setSubmitting(true)

    const { error: signInError } = await signIn(email.trim(), password)
    if (signInError) {
      setError('Incorrect email or password.')
      setSubmitting(false)
      return
    }

    const { data } = await supabase.auth.getUser()
    const authedUser = data.user
    if (!authedUser) {
      setError('Incorrect email or password.')
      setSubmitting(false)
      return
    }

    // Force-first-change: honoured once the server sets this flag on the user.
    // Inactive until then — the metadata key simply won't be present.
    if (authedUser.user_metadata?.force_password_change) {
      setSubmitting(false)
      void navigate({ to: '/reset-password' })
      return
    }

    const resolved = await resolveIdentity(authedUser.id)

    // Allowed in: admin → /admin, buyer → /catalogue.
    if (resolved.kind === 'admin' || resolved.kind === 'buyer') {
      void navigate({ to: homePathFor(resolved) })
      return
    }

    // Not allowed in — drop the session and explain.
    await signOut()
    setSubmitting(false)
    if (resolved.kind === 'blocked') {
      setError(
        resolved.reason === 'suspended'
          ? 'Your account has been suspended.'
          : "Your account isn't active. Contact your Brixon rep.",
      )
    } else {
      setError("This account doesn't have access.")
    }
  }

  return (
    <AuthShell>
      <div className="space-y-8">
        <div className="space-y-2 text-center">
          <h1 className="font-fraunces text-2xl tracking-tight text-ink">
            Sign in
          </h1>
          <p className="font-grotesk text-sm text-ink-soft">
            Trade access to the Brixon fabric catalogue.
          </p>
        </div>

        <form
          className="space-y-6"
          onSubmit={(e) => {
            e.preventDefault()
            void handleSubmit()
          }}
        >
          <div className="space-y-5">
            <InputField
              label="Email"
              type="email"
              value={email}
              onChange={setEmail}
              placeholder="you@house.com"
              leadingIcon={<Mail size={18} />}
            />
            <PasswordInput
              label="Password"
              value={password}
              onChange={setPassword}
              placeholder="••••••••"
            />
          </div>

          {error ? (
            <p className="font-grotesk text-sm text-out">{error}</p>
          ) : null}

          <div className="[&>button]:w-full">
            <PrimaryButton onClick={handleSubmit} disabled={submitting}>
              {submitting ? 'Signing in…' : 'Sign in'}
            </PrimaryButton>
          </div>

          <div className="space-y-3 pt-2">
            <p className="text-center font-grotesk text-xs text-ink-soft">
              New to Brixon?{' '}
              <a href="/signup" className="text-indigo hover:underline">
                Create an account
              </a>
            </p>
            <p className="text-center font-grotesk text-xs text-ink-soft">
              <a href="/forgot-password" className="text-indigo hover:underline">
                Forgot your password?
              </a>
            </p>
          </div>
        </form>
      </div>

      {/*
        Policy footer — required on the public sign-in screen (both "/" and
        "/login") so an unauthenticated visitor can reach the legal pages
        (app-store + Razorpay requirement). Plain anchors point at the public
        PublicLayout routes; they resolve without a session.
      */}
      <footer className="mt-12 border-t border-selvedge pt-6">
        <nav
          aria-label="Legal"
          className="flex flex-wrap items-center justify-center font-grotesk text-xs text-ink-soft"
        >
          <a
            href="/privacy"
            className="inline-flex min-h-[44px] items-center px-3 transition-colors hover:text-indigo hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo/40"
          >
            Privacy
          </a>
          <span aria-hidden="true" className="text-thread">
            ·
          </span>
          <a
            href="/terms"
            className="inline-flex min-h-[44px] items-center px-3 transition-colors hover:text-indigo hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo/40"
          >
            Terms
          </a>
          <span aria-hidden="true" className="text-thread">
            ·
          </span>
          <a
            href="/refund"
            className="inline-flex min-h-[44px] items-center px-3 transition-colors hover:text-indigo hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo/40"
          >
            Refund
          </a>
        </nav>
        <p className="mt-1 text-center font-mono text-[11px] tracking-wide text-thread">
          © Fine Thread Overseas
        </p>
      </footer>
    </AuthShell>
  )
}
