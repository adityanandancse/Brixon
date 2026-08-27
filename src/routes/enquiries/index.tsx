import { useEffect, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { ChevronRight } from 'lucide-react'
import BuyerShell from '../../components/BuyerShell'
import EnquiryStatusBadge from '../../components/EnquiryStatusBadge'
import ProformaDownloadButton from '../../components/ProformaDownloadButton'
import RequireBuyer from '../../lib/require-buyer'
import { useAuth } from '../../lib/auth'
import { supabase } from '../../lib/supabase'
import { relativeDate } from '../../lib/format'

export const Route = createFileRoute('/enquiries/')({
  component: EnquiriesScreen,
})

interface EnquiryRow {
  id: string
  enquiry_ref: string
  status: string
  created_at: string
  note: string | null
}

interface ItemRow {
  enquiry_id: string
  article_no: string
  metres: number
}

interface Aggregate {
  count: number
  metres: number
  articles: string[]
}

function EnquiriesScreen() {
  return (
    <RequireBuyer>
      <EnquiriesListView />
    </RequireBuyer>
  )
}

function EnquiriesListView() {
  const navigate = useNavigate()
  const { identity } = useAuth()
  const buyerId = identity?.kind === 'buyer' ? identity.buyerId : null

  const [partyName, setPartyName] = useState<string | null>(null)
  const [enquiries, setEnquiries] = useState<EnquiryRow[]>([])
  const [aggregates, setAggregates] = useState<Record<string, Aggregate>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [visibleCount, setVisibleCount] = useState(5)

  useEffect(() => {
    if (!buyerId) return
    let active = true
    supabase
      .from('brixon_buyers')
      .select('party_name')
      .eq('id', buyerId)
      .maybeSingle()
      .then(({ data }) => {
        if (active && data) setPartyName((data.party_name as string) ?? null)
      })
    return () => {
      active = false
    }
  }, [buyerId])

  useEffect(() => {
    if (!buyerId) return
    let active = true
    setLoading(true)
    setError(null)

    const load = async () => {
      // RLS scopes this to the buyer's own enquiries.
      const { data: rows, error: rowsError } = await supabase
        .from('brixon_enquiries')
        .select('id, enquiry_ref, status, created_at, note')
        .eq('buyer_id', buyerId)
        .order('created_at', { ascending: false })

      if (!active) return
      if (rowsError) {
        setError("Couldn't load your enquiries. Please try again.")
        setLoading(false)
        return
      }

      const list = (rows ?? []) as EnquiryRow[]
      const agg: Record<string, Aggregate> = {}

      if (list.length > 0) {
        const { data: items } = await supabase
          .from('brixon_enquiry_items')
          .select('enquiry_id, article_no, metres')
          .in(
            'enquiry_id',
            list.map((r) => r.id),
          )
        if (!active) return
        for (const item of (items ?? []) as ItemRow[]) {
          const entry = agg[item.enquiry_id] ?? { count: 0, metres: 0, articles: [] }
          entry.count += 1
          entry.metres += item.metres
          if (entry.articles.length < 3) entry.articles.push(item.article_no)
          agg[item.enquiry_id] = entry
        }
      }

      setEnquiries(list)
      setAggregates(agg)
      setLoading(false)
    }

    void load()
    return () => {
      active = false
    }
  }, [buyerId])

  const openThread = (id: string) =>
    void navigate({ to: '/enquiries/$id', params: { id } })

  return (
    <BuyerShell
      eyebrow={(partyName ?? 'Brixon').toUpperCase()}
      title="Enquiries"
      activeTab="enquiries"
    >
      <div className="space-y-6">
        {loading ? (
          <ListSkeleton />
        ) : error ? (
          <div className="py-16 text-center">
            <p className="font-grotesk text-sm text-out">{error}</p>
          </div>
        ) : enquiries.length === 0 ? (
          <div className="flex flex-col items-center gap-4 py-16 text-center">
            <p className="font-fraunces text-2xl font-normal tracking-tight text-ink">
              No enquiries yet
            </p>
            <p className="max-w-xs font-grotesk text-sm text-ink-soft">
              When you send the desk an enquiry, it'll appear here with its
              status and quote.
            </p>
            <button
              type="button"
              onClick={() => void navigate({ to: '/catalogue', search: {} })}
              className="font-mono text-xs uppercase tracking-[0.2em] text-indigo hover:underline"
            >
              Browse the catalogue
            </button>
          </div>
        ) : (
          <>
          <div className="border-t border-selvedge [&>button:last-child]:border-b-0">
            {enquiries.slice(0, visibleCount).map((enquiry) => {
              const agg = aggregates[enquiry.id]
              const metres = agg?.metres ?? 0
              const articleNos = agg?.articles ?? []
              const articlesLabel =
                articleNos.length === 0
                  ? ''
                  : articleNos.length === 1
                    ? articleNos[0]
                    : `${articleNos[0]} ...`
              return (
                <button
                  key={enquiry.id}
                  type="button"
                  onClick={() => openThread(enquiry.id)}
                  className="flex w-full items-center gap-4 border-b border-selvedge py-4 text-left transition-colors hover:bg-indigo-wash"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-sm font-bold tracking-wide text-ink">
                        {enquiry.enquiry_ref}
                      </span>
                      <EnquiryStatusBadge status={enquiry.status} />
                    </div>
                    <div className="font-mono text-xs text-thread">
                      {articlesLabel ? `${articlesLabel} · ` : ''}
                      {metres.toFixed(1)} m · {relativeDate(enquiry.created_at)}
                    </div>
                    {enquiry.note ? (
                      <div className="truncate font-grotesk text-xs italic text-ink-soft">
                        “{enquiry.note}”
                      </div>
                    ) : null}
                  </div>
                  {enquiry.status === 'ordered' ? (
                    <ProformaDownloadButton
                      orderRef={enquiry.enquiry_ref}
                      variant="compact"
                    />
                  ) : null}
                  <ChevronRight
                    size={18}
                    className="flex-shrink-0 text-thread"
                  />
                </button>
              )
            })}
          </div>
          {enquiries.length > visibleCount ? (
            <div className="text-center">
              <button
                type="button"
                onClick={() => setVisibleCount((v) => v + 5)}
                className="font-mono text-xs uppercase tracking-[0.2em] text-indigo hover:underline"
              >
                Load more
              </button>
            </div>
          ) : null}
          </>
        )}
      </div>
    </BuyerShell>
  )
}

/** Calm placeholder rows that hold the ledger's shape while enquiries load. */
function ListSkeleton() {
  return (
    <div className="border-t border-selvedge [&>div:last-child]:border-b-0">
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          className="flex items-center gap-4 border-b border-selvedge py-4"
        >
          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="h-4 w-32 animate-pulse rounded bg-selvedge/60" />
            <div className="h-3 w-44 animate-pulse rounded bg-selvedge/40" />
          </div>
          <div className="h-4 w-4 animate-pulse rounded bg-selvedge/40" />
        </div>
      ))}
    </div>
  )
}
