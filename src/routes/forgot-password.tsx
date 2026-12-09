import { useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Mail } from 'lucide-react'
import AuthShell from '../components/AuthShell'
import InputField from '../components/InputField'
import PrimaryButton from '../components/PrimaryButton'
import { supabase } from '../lib/supabase'

export const Route = createFileRoute('/forgot-password')({
  component: ForgotPasswordScreen,
})

function ForgotPasswordScreen() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async () => {
    if (submitting) return
    setSubmitting(true)

    // Deliberately ignore the result: never reveal whether an account exists.
    await supabase.auth.resetPasswordForEmail(email.trim())

    setSubmitting(false)
    void navigate({
      to: '/reset-password',
      search: { email: email.trim() },
    })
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
        <h1 className="font-fraunces text-xl text-ink">Reset your password</h1>
        <InputField
          label="Email"
          type="email"
          value={email}
          onChange={setEmail}
          placeholder="you@house.com"
          leadingIcon={<Mail size={18} />}
        />

        <div className="[&>button]:w-full">
          <PrimaryButton onClick={handleSubmit} disabled={submitting}>
            {submitting ? 'Sending…' : 'Send reset code'}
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
