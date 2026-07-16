import { useEffect, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import AuthShell from '../components/AuthShell'
import PasswordInput from '../components/PasswordInput'
import PrimaryButton from '../components/PrimaryButton'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'

export const Route = createFileRoute('/accept-invite')({
  component: AcceptInviteScreen,
})

type LinkState = 'checking' | 'ready' | 'invalid'

function AcceptInviteScreen() {
  const navigate = useNavigate()
  const { user, loading, resolveIdentity } = useAuth()

  const [linkState, setLinkState] = useState<LinkState>('checking')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // The invite link carries a token. detectSessionInUrl turns a hash-style
  // token into a session automatically; a query-style token_hash needs an
  // explicit verifyOtp. Either way we end up with a live session to update.
  useEffect(() => {
    if (loading) return
    let active = true

    const verify = async () => {
      if (user) {
        if (active) setLinkState('ready')
        return
      }

      const params = new URLSearchParams(window.location.search)
      const tokenHash = params.get('token_hash') ?? params.get('token')
      if (tokenHash) {
        const { error: otpError } = await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type: 'invite',
        })
        if (active) setLinkState(otpError ? 'invalid' : 'ready')
        return
      }

      if (active) setLinkState('invalid')
    }

    void verify()
    return () => {
      active = false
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
    const { data, error: updateError } = await supabase.auth.updateUser({
      password,
    })
    if (updateError || !data.user) {
      setError('Could not set your password. The link may have expired.')
      setSaving(false)
      return
    }

    // Activation (flipping brixon_buyers.status invited → active) is handled
    // server-side by the admin Worker in a later phase, not from the client.
    await resolveIdentity(data.user.id)
    void navigate({ to: '/' })
  }

  if (linkState === 'checking') {
    return (
      <AuthShell>
        <p className="text-center font-grotesk text-sm text-ink-soft">
          Checking your invite…
        </p>
      </AuthShell>
    )
  }

  if (linkState === 'invalid') {
    return (
      <AuthShell>
        <div className="space-y-2 text-center">
          <h1 className="font-fraunces text-xl text-ink">Invite not valid</h1>
          <p className="font-grotesk text-sm text-ink-soft">
            This invite link is missing, invalid, or has expired. Contact your
            Brixon rep for a fresh invite.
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
        <h1 className="font-fraunces text-xl text-ink">Set your password</h1>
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
            {saving ? 'Setting password…' : 'Set password & sign in'}
          </PrimaryButton>
        </div>
      </form>
    </AuthShell>
  )
}
