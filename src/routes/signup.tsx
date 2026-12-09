import { useEffect, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Building2, Mail } from 'lucide-react'
import AuthShell from '../components/AuthShell'
import InputField from '../components/InputField'
import PasswordInput from '../components/PasswordInput'
import PrimaryButton from '../components/PrimaryButton'
import { supabase } from '../lib/supabase'
import { homePathFor, useAuth } from '../lib/auth'

export const Route = createFileRoute('/signup')({
  component: SignUpScreen,
})

const MIN_PASSWORD = 10

function SignUpScreen() {
  const navigate = useNavigate()
  const { user, identity, loading, resolveIdentity } = useAuth()

  const [businessName, setBusinessName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [nameError, setNameError] = useState<string | null>(null)
  const [alreadyAccount, setAlreadyAccount] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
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
    setNameError(null)
    setAlreadyAccount(false)
    setNotice(null)

    if (!businessName.trim()) {
      setNameError('Business name is required.')
      return
    }
    if (password.length < MIN_PASSWORD) {
      setError(`Use at least ${MIN_PASSWORD} characters.`)
      return
    }

    setSubmitting(true)

    const { data, error: signUpError } = await supabase.auth.signUp({
      email: email.trim(),
      password,
    })

    if (signUpError) {
      const msg = signUpError.message.toLowerCase()
      if (msg.includes('already registered') || msg.includes('user already registered')) {
        setAlreadyAccount(true)
      } else {
        setError('Could not create your account. Please try again.')
      }
      setSubmitting(false)
      return
    }

    // Email confirmation unexpectedly on — no session yet. Can't call the RPC
    // without an authenticated caller, so stop and point them back to sign-in.
    if (!data.session) {
      setNotice('Check your email to confirm your account, then sign in.')
      setSubmitting(false)
      return
    }

    // With a live session, create the caller's own active buyer row.
    const { error: rpcErr } = await supabase.rpc('brixon_self_signup', {
      p_party_name: businessName.trim(),
    })
    if (rpcErr) {
      const msg = rpcErr.message.toLowerCase()
      if (msg.includes('already_admin')) {
        setError('This email is a staff account — use the staff sign-in.')
      } else if (msg.includes('party_name_required')) {
        setNameError('Business name is required.')
      } else {
        setError('Could not finish setting up your account. Please try again.')
      }
      setSubmitting(false)
      return
    }

    const { data: userData } = await supabase.auth.getUser()
    const authedUser = userData.user
    if (!authedUser) {
      setError('Could not finish setting up your account. Please try again.')
      setSubmitting(false)
      return
    }

    await resolveIdentity(authedUser.id)
    void navigate({ to: '/catalogue' })
  }

  return (
    <AuthShell>
      <div className="space-y-8">
        <div className="space-y-2 text-center">
          <h1 className="font-fraunces text-2xl tracking-tight text-ink">
            Create an account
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
            <div className="space-y-1.5">
              <InputField
                label="Business name"
                value={businessName}
                onChange={setBusinessName}
                placeholder="Kapoor Textiles"
                leadingIcon={<Building2 size={18} />}
              />
              {nameError ? (
                <p className="font-grotesk text-sm text-out">{nameError}</p>
              ) : null}
            </div>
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
              placeholder="At least 10 characters"
            />
          </div>

          {alreadyAccount ? (
            <p className="font-grotesk text-sm text-out">
              You already have an account.{' '}
              <a href="/login" className="text-indigo hover:underline">
                Sign in
              </a>
            </p>
          ) : error ? (
            <p className="font-grotesk text-sm text-out">{error}</p>
          ) : notice ? (
            <p className="font-grotesk text-sm text-ink-soft">{notice}</p>
          ) : null}

          <div className="[&>button]:w-full">
            <PrimaryButton onClick={handleSubmit} disabled={submitting}>
              {submitting ? 'Creating account…' : 'Create account'}
            </PrimaryButton>
          </div>

          <p className="text-center font-grotesk text-xs text-ink-soft">
            Already have an account?{' '}
            <a href="/login" className="text-indigo hover:underline">
              Sign in
            </a>
          </p>
        </form>
      </div>
    </AuthShell>
  )
}
