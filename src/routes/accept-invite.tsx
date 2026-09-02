import { useEffect, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import AuthShell from '../components/AuthShell'
import PasswordInput from '../components/PasswordInput'
import PrimaryButton from '../components/PrimaryButton'
import { supabase } from '../lib/supabase'
import { homePathFor, useAuth } from '../lib/auth'

export const Route = createFileRoute('/accept-invite')({
  component: AcceptInviteScreen,
})

type LinkState = 'checking' | 'ready' | 'invalid'

function AcceptInviteScreen() {
  const navigate = useNavigate()
  const { user, loading, resolveIdentity } = useAuth()

  const [linkState, setLinkState] = useState<LinkState>('checking')
  const [tokenHash, setTokenHash] = useState<string | null>(null)
  const [otpType, setOtpType] = useState<'invite' | 'recovery'>('invite')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // Verify-on-user-action: on load we only READ the token_hash from the URL and
  // stash it. We deliberately do NOT call verifyOtp here — an email pre-fetcher
  // doing a headless GET would otherwise burn the single-use token before the
  // human clicks. verifyOtp runs only from handleSubmit, i.e. a real click.
  useEffect(() => {
    if (loading) return
    if (user) {
      setLinkState('ready')
      return
    }

    const params = new URLSearchParams(window.location.search)
    const hash = params.get('token_hash') ?? params.get('token')
    // Existing-user re-invites arrive as type=recovery; fresh invites as
    // type=invite. Default to 'invite' when the param is absent.
    const type = (params.get('type') as 'invite' | 'recovery') ?? 'invite'
    if (hash) {
      setTokenHash(hash)
      setOtpType(type)
      setLinkState('ready')
    } else {
      setLinkState('invalid')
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
    // establishes the session; then we set the password on the same request.
    if (!user) {
      if (!tokenHash) {
        setError('This invite link is missing or invalid.')
        setSaving(false)
        return
      }
      const { error: otpError } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: otpType,
      })
      if (otpError) {
        setError('This invite link is invalid or has expired.')
        setSaving(false)
        return
      }
    }

    const { data, error: updateError } = await supabase.auth.updateUser({
      password,
    })
    if (updateError || !data.user) {
      setError('Could not set your password. The link may have expired.')
      setSaving(false)
      return
    }

    // Self-activate: flip this buyer invited → active (or stamp the admin's
    // last_active_at) now that the password is set. Best-effort — if it errors
    // we log and carry on; the password succeeded and the user must still land
    // in the app. resolveIdentity runs AFTER this so it reflects active status.
    const { error: activateError } = await supabase.rpc(
      'brixon_activate_after_invite',
    )
    if (activateError) {
      console.error('brixon_activate_after_invite failed', activateError)
    }

    const resolved = await resolveIdentity(data.user.id)
    void navigate({ to: homePathFor(resolved) })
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
