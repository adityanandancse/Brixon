import { useEffect, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import AuthShell from '../components/AuthShell'
import PasswordInput from '../components/PasswordInput'
import PrimaryButton from '../components/PrimaryButton'
import { supabase } from '../lib/supabase'
import { homePathFor, useAuth } from '../lib/auth'

export const Route = createFileRoute('/reset-password')({
  component: ResetPasswordScreen,
})

type SessionState = 'checking' | 'ready' | 'invalid'

function ResetPasswordScreen() {
  const navigate = useNavigate()
  const { user, loading, resolveIdentity } = useAuth()

  const [sessionState, setSessionState] = useState<SessionState>('checking')
  const [tokenHash, setTokenHash] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // Verify-on-user-action: on load we only READ the recovery token_hash and
  // stash it — we do NOT exchange it for a session here. An email pre-fetcher's
  // headless GET would otherwise consume the single-use token before the human
  // clicks. verifyOtp runs only from handleSubmit, i.e. a real click.
  useEffect(() => {
    if (loading) return
    if (user) {
      setSessionState('ready')
      return
    }

    const params = new URLSearchParams(window.location.search)
    const hash = params.get('token_hash') ?? params.get('token')
    if (hash) {
      setTokenHash(hash)
      setSessionState('ready')
    } else {
      setSessionState('invalid')
    }
  }, [loading, user])

  const handleSubmit = async () => {
    if (saving) return
    setError(null)

    if (password.length < 8) {
      setError('Use at least 8 characters.')
      return
    }
    if (password !== confirm) {
      setError('Passwords do not match.')
      return
    }

    setSaving(true)

    // Only now — on a genuine user action — do we consume the token. This
    // establishes the session; then we set the new password on the same flow.
    if (!user) {
      if (!tokenHash) {
        setError('This reset link is missing or invalid.')
        setSaving(false)
        return
      }
      const { error: otpError } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: 'recovery',
      })
      if (otpError) {
        setError('This reset link is invalid or has expired.')
        setSaving(false)
        return
      }
    }

    const { data, error: updateError } = await supabase.auth.updateUser({
      password,
    })
    if (updateError || !data.user) {
      setError('Could not update your password. The link may have expired.')
      setSaving(false)
      return
    }

    // Self-activate: flip this buyer invited → active (or stamp the admin's
    // last_active_at) now that the new password is set. Best-effort — if it
    // errors we log and carry on; the password succeeded and the user must
    // still land in the app. resolveIdentity runs AFTER so it sees active.
    const { error: activateError } = await supabase.rpc(
      'brixon_activate_after_invite',
    )
    if (activateError) {
      console.error('brixon_activate_after_invite failed', activateError)
    }

    const resolved = await resolveIdentity(data.user.id)
    void navigate({ to: homePathFor(resolved) })
  }

  if (sessionState === 'checking') {
    return (
      <AuthShell>
        <p className="text-center font-grotesk text-sm text-ink-soft">
          Verifying your reset link…
        </p>
      </AuthShell>
    )
  }

  if (sessionState === 'invalid') {
    return (
      <AuthShell>
        <div className="space-y-2 text-center">
          <h1 className="font-fraunces text-xl text-ink">Link expired</h1>
          <p className="font-grotesk text-sm text-ink-soft">
            This reset link is invalid or expired. Request a new one from the
            sign-in screen.
          </p>
          <p className="pt-1 font-grotesk text-xs">
            <a href="/forgot-password" className="text-indigo hover:underline">
              Send a new reset link
            </a>
          </p>
        </div>
      </AuthShell>
    )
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
        <h1 className="font-fraunces text-xl text-ink">Choose a new password</h1>
        <PasswordInput
          label="New password"
          value={password}
          onChange={setPassword}
          placeholder="••••••••"
        />
        <PasswordInput
          label="Confirm password"
          value={confirm}
          onChange={setConfirm}
          placeholder="••••••••"
        />

        {error ? (
          <p className="font-grotesk text-sm text-out">{error}</p>
        ) : null}

        <div className="[&>button]:w-full">
          <PrimaryButton onClick={handleSubmit} disabled={saving}>
            {saving ? 'Updating…' : 'Update password'}
          </PrimaryButton>
        </div>
      </form>
    </AuthShell>
  )
}
