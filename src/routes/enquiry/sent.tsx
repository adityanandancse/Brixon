import { useEffect, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Check } from 'lucide-react'
import GhostButton from '../../components/GhostButton'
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
    else void navigate({ to: '/', search: {} })
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-5 bg-paper px-6 text-center">
      <div className="flex h-20 w-20 items-center justify-center rounded-full bg-indigo text-cloth">
        <Check size={36} strokeWidth={2.5} />
      </div>

      <div className="space-y-2">
        <h1 className="font-fraunces text-3xl text-ink">Enquiry sent</h1>
        <p className="max-w-xs font-grotesk text-sm text-ink-soft">
          The Brixon desk has it. You'll get a push the moment it's quoted.
        </p>
      </div>

      {chip ? (
        <div className="rounded-lg border border-selvedge bg-cloth px-4 py-2 font-mono text-xs uppercase tracking-widest text-ink">
          Ref · {chip}
        </div>
      ) : null}

      <div className="pt-2 [&>button]:w-full">
        <GhostButton onClick={viewEnquiry}>View enquiry</GhostButton>
      </div>
    </div>
  )
}
