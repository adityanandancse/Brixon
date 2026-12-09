import { useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { KeyRound, Mail } from 'lucide-react'
import AuthShell from '../components/AuthShell'
import InputField from '../components/InputField'
import PasswordInput from '../components/PasswordInput'
import PrimaryButton from '../components/PrimaryButton'
import { supabase } from '../lib/supabase'
import { homePathFor, useAuth } from '../lib/auth'

export const Route = createFileRoute('/reset-password')({
  component: ResetPasswordScreen,
  validateSearch: (search: Record<string, unknown>): { email?: string } => ({
    email: typeof search.email === 'string' ? search.email : undefined,
  }),
})

const MIN_PASSWORD = 10

function ResetPasswordScreen() {
  const navigate = useNavigate()
  const { email: emailParam } = Route.useSearch()
  const { resolveIdentity } = useAuth()

  const [email, setEmail] = useState(emailParam ?? '')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const handleSubmit = async () => {
    if (saving) return
    setError(null)

    if (password.length < MIN_PASSWORD) {
      setError(`Use at least ${MIN_PASSWORD} characters.`)
      return
    }

    setSaving(true)

    const { error: otpError } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token: code.trim(),
      type: 'recovery',
    })
    if (otpError) {
      setError('That code is invalid or expired.')
      setSaving(false)
      return
    }

    const { data, error: updateError } = await supabase.auth.updateUser({
      password,
    })
    if (updateError || !data.user) {
      setError('Could not update your password. Please try again.')
      setSaving(false)
      return
    }

    const resolved = await resolveIdentity(data.user.id)
    void navigate({ to: homePathFor(resolved) })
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
        <div className="space-y-2">
          <h1 className="font-fraunces text-xl text-ink">
            Choose a new password
          </h1>
          <p className="font-grotesk text-sm text-ink-soft">
            We've emailed you a 6-digit code.
          </p>
        </div>

        <InputField
          label="Email"
          type="email"
          value={email}
          onChange={setEmail}
          placeholder="you@house.com"
          leadingIcon={<Mail size={18} />}
        />
        <InputField
          label="6-digit code"
          value={code}
          onChange={setCode}
          placeholder="123456"
          leadingIcon={<KeyRound size={18} />}
        />
        <PasswordInput
          label="New password"
          value={password}
          onChange={setPassword}
          placeholder="At least 10 characters"
        />

        {error ? (
          <p className="font-grotesk text-sm text-out">{error}</p>
        ) : null}

        <div className="[&>button]:w-full">
          <PrimaryButton onClick={handleSubmit} disabled={saving}>
            {saving ? 'Updating…' : 'Update password'}
          </PrimaryButton>
        </div>

        <p className="text-center font-grotesk text-xs text-ink-soft">
          <a href="/login" className="text-indigo hover:underline">
            Back to sign in
          </a>
        </p>
      </form>
    </AuthShell>
  )
}
