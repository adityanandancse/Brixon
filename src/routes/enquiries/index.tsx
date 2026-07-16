import { useEffect, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import BuyerShell from '../../components/BuyerShell'
import Swatch from '../../components/Swatch'
import EnquiryStatusBadge from '../../components/EnquiryStatusBadge'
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
      <div className="space-y-3">
        {loading ? (
            <p className="font-mono text-xs uppercase tracking-widest text-thread">
              Loading…
            </p>
          ) : error ? (
            <p className="rounded-xl border border-selvedge bg-cloth px-4 py-6 text-center font-grotesk text-sm text-out">
              {error}
            </p>
          ) : enquiries.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-16 text-center">
              <p className="font-fraunces text-xl text-ink">No enquiries yet</p>
              <button
                type="button"
                onClick={() => void navigate({ to: '/', search: {} })}
                className="font-mono text-xs uppercase tracking-widest text-indigo hover:underline"
              >
                Browse the catalogue
              </button>
            </div>
          ) : (
            enquiries.map((enquiry) => {
              const agg = aggregates[enquiry.id]
              const count = agg?.count ?? 0
              const metres = agg?.metres ?? 0
              const articles = agg?.articles ?? []
              return (
                <button
                  key={enquiry.id}
                  type="button"
                  onClick={() => openThread(enquiry.id)}
                  className="flex w-full flex-col gap-3 rounded-xl border border-selvedge bg-cloth p-4 text-left transition hover:border-indigo/40"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-mono text-sm font-bold text-ink">
                      {enquiry.enquiry_ref}
                    </span>
                    <EnquiryStatusBadge status={enquiry.status} />
                  </div>

                  {articles.length > 0 ? (
                    <div className="flex gap-1.5">
                      {articles.map((articleNo) => (
                        <Swatch key={articleNo} seed={articleNo} size="sm" />
                      ))}
                    </div>
                  ) : null}

                  <div className="font-mono text-xs text-thread">
                    {count} {count === 1 ? 'article' : 'articles'} ·{' '}
                    {metres.toFixed(1)} m · {relativeDate(enquiry.created_at)}
                  </div>
                </button>
              )
            })
          )}
      </div>
    </BuyerShell>
  )
}
