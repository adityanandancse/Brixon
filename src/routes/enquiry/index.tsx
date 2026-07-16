import { useEffect, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Send, X } from 'lucide-react'
import Swatch from '../../components/Swatch'
import StepperInput from '../../components/StepperInput'
import PrimaryButton from '../../components/PrimaryButton'
import IconButton from '../../components/IconButton'
import RequireBuyer from '../../lib/require-buyer'
import { useAuth } from '../../lib/auth'
import { supabase } from '../../lib/supabase'
import { useEnquiryCart } from '../../lib/enquiry-cart'

export const Route = createFileRoute('/enquiry/')({ component: EnquiryScreen })

function EnquiryScreen() {
  return (
    <RequireBuyer>
      <EnquiryCartView />
    </RequireBuyer>
  )
}

function EnquiryCartView() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { items, articleCount, totalMetres, updateMetres, removeItem, clear } =
    useEnquiryCart()

  const [partyName, setPartyName] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // The buyer may read their own row; used only to show who's submitting.
  useEffect(() => {
    if (!user) return
    let active = true
    supabase
      .from('brixon_buyers')
      .select('party_name')
      .eq('auth_user_id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (active && data) setPartyName((data.party_name as string) ?? null)
      })
    return () => {
      active = false
    }
  }, [user])

  const close = () => void navigate({ to: '/', search: {} })

  const send = async () => {
    if (submitting || items.length === 0) return
    setError(null)
    setSubmitting(true)

    const { data, error: rpcError } = await supabase.rpc('submit_brixon_enquiry', {
      p_items: items.map((i) => ({ article_no: i.articleNo, metres: i.metres })),
      p_notes: note.trim() || null,
    })

    if (rpcError) {
      setError("Couldn't send your enquiry. Please try again.")
      setSubmitting(false)
      return
    }

    // The RPC returns the new enquiry id (scalar, or a row carrying it).
    const id = extractEnquiryId(data)
    clear()
    void navigate({ to: '/enquiry/sent', search: id ? { id } : {} })
  }

  if (items.length === 0) {
    return (
      <Shell onClose={close} count={0}>
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-16 text-center">
          <p className="font-fraunces text-xl text-ink">Your enquiry is empty</p>
          <button
            type="button"
            onClick={close}
            className="font-mono text-xs uppercase tracking-widest text-indigo hover:underline"
          >
            Browse the catalogue
          </button>
        </div>
      </Shell>
    )
  }

  return (
    <Shell onClose={close} count={articleCount}>
      <main className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
        <div className="space-y-2">
          {items.map((item) => (
            <div
              key={item.articleNo}
              className="flex items-center gap-3 rounded-xl border border-selvedge bg-cloth p-3"
            >
              <Swatch seed={item.articleNo} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="font-mono text-sm font-bold text-ink">
                  {item.articleNo}
                </div>
                <div className="truncate font-grotesk text-sm text-ink-soft">
                  {item.name}
                </div>
                <button
                  type="button"
                  onClick={() => removeItem(item.articleNo)}
                  className="mt-1 font-mono text-[11px] uppercase tracking-widest text-thread hover:text-out"
                >
                  Remove
                </button>
              </div>
              <div className="flex flex-col items-end gap-1">
                <StepperInput
                  value={item.metres}
                  onChange={(v) => updateMetres(item.articleNo, v)}
                  step={0.5}
                  min={0.5}
                />
                <span className="font-mono text-[11px] text-thread">metres</span>
              </div>
            </div>
          ))}
        </div>

        {/* SUMMARY */}
        <div className="space-y-2 rounded-xl border border-selvedge bg-cloth p-4">
          <div className="flex items-baseline justify-between">
            <span className="font-grotesk text-sm text-ink-soft">Articles</span>
            <span className="font-mono text-sm text-ink">{articleCount}</span>
          </div>
          <div className="flex items-baseline justify-between">
            <span className="font-grotesk text-sm text-ink-soft">
              Total length
            </span>
            <span className="font-mono text-sm text-ink">
              {totalMetres.toFixed(1)} m
            </span>
          </div>
          {partyName ? (
            <div className="border-t border-selvedge pt-2 font-grotesk text-xs text-thread">
              Submitting as{' '}
              <span className="font-grotesk text-ink-soft">{partyName}</span>
            </div>
          ) : null}
        </div>

        {/* NOTE */}
        <div className="space-y-1.5">
          <label
            htmlFor="enquiry-note"
            className="block font-mono text-[11px] uppercase tracking-widest text-thread"
          >
            Note for the desk · optional
          </label>
          <textarea
            id="enquiry-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            placeholder="e.g. Need delivery before month-end"
            className="w-full resize-none rounded-lg border border-selvedge bg-cloth p-3 font-grotesk text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
          />
        </div>

        {error ? (
          <p className="font-grotesk text-sm text-out">{error}</p>
        ) : null}
      </main>

      <div className="sticky bottom-0 border-t border-selvedge bg-paper px-5 py-3 [&>button]:w-full">
        <PrimaryButton
          onClick={() => void send()}
          disabled={submitting || items.length === 0}
          icon={<Send size={16} />}
        >
          {submitting ? 'Sending…' : 'Send enquiry'}
        </PrimaryButton>
      </div>
    </Shell>
  )
}

function Shell({
  children,
  onClose,
  count,
}: {
  children: React.ReactNode
  onClose: () => void
  count: number
}) {
  return (
    <div className="min-h-screen bg-paper">
      <div className="mx-auto flex min-h-screen max-w-md flex-col">
        <header className="flex items-end justify-between border-b border-selvedge bg-paper px-5 py-4">
          <div className="space-y-1">
            <div className="font-mono text-[11px] uppercase tracking-widest text-thread">
              {count} {count === 1 ? 'article' : 'articles'}
            </div>
            <h1 className="font-fraunces text-2xl leading-none text-ink">
              Your enquiry
            </h1>
          </div>
          <IconButton
            icon={<X size={18} />}
            ariaLabel="Close enquiry"
            variant="ghost"
            onClick={onClose}
          />
        </header>
        {children}
      </div>
    </div>
  )
}

/** The submit RPC may return the id as a scalar or wrapped in a row. */
function extractEnquiryId(data: unknown): string | undefined {
  if (typeof data === 'string') return data
  if (data && typeof data === 'object') {
    const row = data as Record<string, unknown>
    const candidate = row.id ?? row.enquiry_id
    if (typeof candidate === 'string') return candidate
  }
  return undefined
}
