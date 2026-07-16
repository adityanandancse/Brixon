import { useEffect, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Mail } from 'lucide-react'
import AuthShell from '../components/AuthShell'
import InputField from '../components/InputField'
import PasswordInput from '../components/PasswordInput'
import PrimaryButton from '../components/PrimaryButton'
import { supabase } from '../lib/supabase'
import { homePathFor, useAuth } from '../lib/auth'

export const Route = createFileRoute('/login')({ component: LoginScreen })

function LoginScreen() {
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

    // Allowed in: admin → /admin, buyer → /. homePathFor keeps the /admin
    // target as a plain string until that route lands in a later phase.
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
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          void handleSubmit()
        }}
      >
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

        {error ? (
          <p className="font-grotesk text-sm text-out">{error}</p>
        ) : null}

        <div className="[&>button]:w-full">
          <PrimaryButton onClick={handleSubmit} disabled={submitting}>
            {submitting ? 'Signing in…' : 'Sign in'}
          </PrimaryButton>
        </div>

        <p className="pt-1 text-center font-mono text-[11px] text-thread">
          Invite only · contact your Brixon rep for access
        </p>
        <p className="text-center font-grotesk text-xs text-ink-soft">
          <a href="/forgot-password" className="text-indigo hover:underline">
            Forgot your password?
          </a>
        </p>
      </form>
    </AuthShell>
  )
}
