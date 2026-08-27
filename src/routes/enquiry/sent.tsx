import { useEffect, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import PrimaryButton from '../../components/PrimaryButton'
import RequireBuyer from '../../lib/require-buyer'
import { supabase } from '../../lib/supabase'

interface SentSearch {
  id?: string
}

export const Route = createFileRoute('/enquiry/sent')({
  component: EnquirySentScreen,
  validateSearch: (search: Record<string, unknown>): SentSearch => ({
    id: typeof search.id === 'string' && search.id.length > 0 ? search.id : undefined,
  }),
})

function EnquirySentScreen() {
  return (
    <RequireBuyer>
      <EnquirySentView />
    </RequireBuyer>
  )
}

function EnquirySentView() {
  const navigate = useNavigate()
  const { id } = Route.useSearch()
  const [ref, setRef] = useState<string | null>(null)

  // The buyer may read their own enquiry (RLS); resolve the human ref for the
  // chip. Reading is allowed — submission still went through the RPC.
  useEffect(() => {
    if (!id) return
    let active = true
    supabase
      .from('brixon_enquiries')
      .select('enquiry_ref')
      .eq('id', id)
      .single()
      .then(({ data }) => {
        if (active && data) setRef((data.enquiry_ref as string) ?? null)
      })
    return () => {
      active = false
    }
  }, [id])

  const chip = ref ?? id ?? null

  const viewEnquiry = () => {
    if (id) void navigate({ to: '/enquiries/$id', params: { id } })
    else void navigate({ to: '/catalogue', search: {} })
  }

  const browse = () => void navigate({ to: '/catalogue', search: {} })

  return (
    <div className="min-h-screen bg-paper">
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-7 px-6 text-center">
        <div className="space-y-3">
          <div className="font-mono text-[11px] uppercase tracking-[0.25em] text-thread">
            Delivered to the desk
          </div>
          <h1 className="font-fraunces text-3xl font-normal tracking-tight text-ink">
            Enquiry sent
          </h1>
          <p className="mx-auto max-w-xs font-grotesk text-sm text-ink-soft">
            The Brixon desk has it. You'll get a push the moment it's quoted.
          </p>
        </div>

        {chip ? (
          <div className="inline-flex items-center gap-2 rounded-lg border border-selvedge bg-cloth px-4 py-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-thread">
              Ref
            </span>
            <span className="font-mono text-sm font-bold tracking-wide text-ink">
              {chip}
            </span>
          </div>
        ) : null}

        <div className="flex w-full max-w-xs flex-col items-center gap-4 pt-2">
          <div className="w-full [&>button]:w-full">
            <PrimaryButton onClick={viewEnquiry}>View enquiry</PrimaryButton>
          </div>
          <button
            type="button"
            onClick={browse}
            className="font-mono text-xs uppercase tracking-[0.2em] text-indigo hover:underline"
          >
            Back to catalogue
          </button>
        </div>
      </div>
    </div>
  )
}
