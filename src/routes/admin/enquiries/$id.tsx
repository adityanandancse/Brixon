import { useEffect, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { ChevronLeft } from 'lucide-react'
import AdminShell from '../../../components/AdminShell'
import MessageBubble from '../../../components/MessageBubble'
import Swatch from '../../../components/Swatch'
import PrimaryButton from '../../../components/PrimaryButton'
import GhostButton from '../../../components/GhostButton'
import EnquiryStatusBadge from '../../../components/EnquiryStatusBadge'
import RequireAdmin from '../../../lib/require-admin'
import { supabase } from '../../../lib/supabase'
import { clockTime, relativeDate } from '../../../lib/format'

export const Route = createFileRoute('/admin/enquiries/$id')({
  component: AdminEnquiryDetailScreen,
})

interface EnquiryHead {
  enquiry_ref: string
  status: string
  note: string | null
  created_at: string
  buyer_id: string
}

/**
 * The admin branch of brixon_get_article returns lots WITH labels
 * ({ label, metres }) plus hsn_code — the desk view. Typed loosely so we can
 * normalise whatever shape the RPC hands back.
 */
interface AdminArticle {
  article_no: string
  name: string
  shade: string | null
  total_metres: number
  lot_count: number
  stock_status: string
  lots: unknown[]
  hsn_code?: string | null
}

interface ArticleLine {
  article_no: string
  metres: number
  article: AdminArticle | null
}

interface MessageRow {
  id: string
  sender: string
  body: string
  created_at: string
}

type Phase = 'loading' | 'notFound' | 'error' | 'ready'

/** Map a labeled lot to the desk string "T1·22" (labels stay desk-only). */
function lotLabel(lot: unknown): string {
  if (typeof lot === 'number') return String(lot)
  if (lot && typeof lot === 'object') {
    const l = lot as { label?: unknown; metres?: unknown }
    const label = typeof l.label === 'string' ? l.label : ''
    const metres = l.metres
    return label ? `${label}·${metres}` : String(metres ?? '')
  }
  return ''
}

function AdminEnquiryDetailScreen() {
  return (
    <RequireAdmin>
      <AdminEnquiryDetailView />
    </RequireAdmin>
  )
}

function AdminEnquiryDetailView() {
  const navigate = useNavigate()
  const { id } = Route.useParams()

  const [phase, setPhase] = useState<Phase>('loading')
  const [head, setHead] = useState<EnquiryHead | null>(null)
  const [partyName, setPartyName] = useState<string>('—')
  const [ftoPartyNo, setFtoPartyNo] = useState<string>('—')
  const [lines, setLines] = useState<ArticleLine[]>([])
  const [messages, setMessages] = useState<MessageRow[]>([])

  const [rates, setRates] = useState<Record<string, string>>({})
  const [reply, setReply] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const [ftoNote, setFtoNote] = useState(false)

  useEffect(() => {
    let active = true
    setPhase('loading')

    const load = async () => {
      // Admin RLS grants a full read across all buyers.
      const { data: enquiry, error } = await supabase
        .from('brixon_enquiries')
        .select('enquiry_ref, status, note, created_at, buyer_id')
        .eq('id', id)
        .maybeSingle()

      if (!active) return
      if (error) {
        setPhase('error')
        return
      }
      if (!enquiry) {
        setPhase('notFound')
        return
      }
      const enquiryHead = enquiry as EnquiryHead
      setHead(enquiryHead)

      const [buyerRes, itemsRes, messagesRes] = await Promise.all([
        supabase
          .from('brixon_buyers')
          .select('party_name, fto_party_no')
          .eq('id', enquiryHead.buyer_id)
          .maybeSingle(),
        supabase
          .from('brixon_enquiry_items')
          .select('article_no, metres')
          .eq('enquiry_id', id),
        supabase
          .from('brixon_enquiry_messages')
          .select('id, sender, body, created_at')
          .eq('enquiry_id', id)
          .order('created_at', { ascending: true }),
      ])

      if (!active) return
      if (buyerRes.data) {
        setPartyName((buyerRes.data.party_name as string) ?? '—')
        setFtoPartyNo((buyerRes.data.fto_party_no as string) ?? '—')
      }
      setMessages((messagesRes.data ?? []) as MessageRow[])

      const items = (itemsRes.data ?? []) as {
        article_no: string
        metres: number
      }[]

      // Desk detail: each article via the admin RPC branch (labeled lots).
      const articles = await Promise.all(
        items.map((item) =>
          supabase
            .rpc('brixon_get_article', { p_article_no: item.article_no })
            .then(({ data }) => (data ?? null) as AdminArticle | null),
        ),
      )

      if (!active) return
      setLines(
        items.map((item, i) => ({
          article_no: item.article_no,
          metres: item.metres,
          article: articles[i],
        })),
      )
      setPhase('ready')
    }

    void load()
    return () => {
      active = false
    }
  }, [id])

  // Realtime: prior/new messages appear as they land (deduped by id).
  useEffect(() => {
    const channel = supabase
      .channel(`admin-enquiry:${id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'brixon_enquiry_messages',
          filter: `enquiry_id=eq.${id}`,
        },
        (payload) => {
          const row = payload.new as MessageRow
          setMessages((prev) =>
            prev.some((m) => m.id === row.id) ? prev : [...prev, row],
          )
        },
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [id])

  const setRate = (articleNo: string, value: string) =>
    setRates((prev) => ({ ...prev, [articleNo]: value }))

  const quoteSummary = () => {
    const rated = lines
      .filter((line) => rates[line.article_no]?.trim())
      .map((line) => `${line.article_no} · ${rates[line.article_no].trim()}/m`)
    return rated.length > 0 ? `Quote: ${rated.join(', ')}` : ''
  }

  const composedBody = [reply.trim(), quoteSummary()].filter(Boolean).join('\n\n')

  const sendQuote = async () => {
    if (!composedBody || sending) return
    setSending(true)
    setSendError(null)

    // A structured quote-storage table could be added later (Phase 13). For now
    // the quote lives in the buyer-visible message thread: mark it quoted, then
    // send the details as a message. Both go through RPCs, never a direct write.
    const { error: statusError } = await supabase.rpc('update_enquiry_status', {
      p_enquiry_id: id,
      p_new_status: 'quoted',
      p_note: 'Quoted',
    })
    if (statusError) {
      setSendError("Couldn't send the quote. Please try again.")
      setSending(false)
      return
    }

    const { error: messageError } = await supabase.rpc('send_enquiry_message', {
      p_enquiry_id: id,
      p_body: composedBody,
    })
    if (messageError) {
      setSendError('Status updated, but the message failed to send.')
      setSending(false)
      return
    }

    setHead((prev) => (prev ? { ...prev, status: 'quoted' } : prev))
    setReply('')
    setRates({})
    setSent(true)
    setSending(false)
  }

  const convertToOrder = () => {
    // STUB — FTO ERP integration is Phase 13. No real implementation here.
    setFtoNote(true)
  }

  if (phase === 'loading') {
    return (
      <AdminShell eyebrow="Brixon Admin" title="Enquiry" activeTab="enquiries">
        <CenteredShell>
          <span className="font-mono text-xs uppercase tracking-widest text-thread">
            Loading…
          </span>
        </CenteredShell>
      </AdminShell>
    )
  }

  if (phase === 'notFound') {
    return (
      <AdminShell eyebrow="Brixon Admin" title="Enquiry" activeTab="enquiries">
        <CenteredShell>
          <h1 className="font-fraunces text-xl text-ink">Enquiry not found</h1>
          <BackLink onClick={() => void navigate({ to: '/admin/enquiries' })} />
        </CenteredShell>
      </AdminShell>
    )
  }

  if (phase === 'error' || !head) {
    return (
      <AdminShell eyebrow="Brixon Admin" title="Enquiry" activeTab="enquiries">
        <CenteredShell>
          <p className="font-grotesk text-sm text-out">
            Couldn't load this enquiry. Please try again.
          </p>
          <BackLink onClick={() => void navigate({ to: '/admin/enquiries' })} />
        </CenteredShell>
      </AdminShell>
    )
  }

  return (
    <AdminShell
      eyebrow="Brixon Admin"
      title={head.enquiry_ref}
      activeTab="enquiries"
    >
      <div className="space-y-6">
        {/* BACK */}
        <BackLink onClick={() => void navigate({ to: '/admin/enquiries' })} />

        <div className="flex items-center gap-3">
          <EnquiryStatusBadge status={head.status} />
          <span className="font-mono text-sm font-bold text-ink">
            {head.enquiry_ref}
          </span>
        </div>

        {/* ENQUIRY META */}
        <div className="font-mono text-xs uppercase tracking-widest text-thread">
          {partyName} · {ftoPartyNo} · {clockTime(head.created_at)} ·{' '}
          {relativeDate(head.created_at)}
        </div>

        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          {/* ARTICLE LINES */}
          <div className="space-y-4">
            <h2 className="font-mono text-xs uppercase tracking-widest text-thread">
              Article lines
            </h2>

            <div className="space-y-2">
              {lines.map((line) => {
                const lots = (line.article?.lots ?? [])
                  .map(lotLabel)
                  .filter(Boolean)
                  .join(' ')
                return (
                  <div
                    key={line.article_no}
                    className="flex items-start gap-3 rounded-xl border border-selvedge bg-cloth p-4"
                  >
                    <Swatch seed={line.article_no} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="font-mono text-sm font-bold text-ink">
                        {line.article_no}
                      </div>
                      <div className="truncate font-grotesk text-sm text-ink-soft">
                        {line.article?.name ?? 'Unknown article'}
                      </div>
                      {lots ? (
                        <div className="mt-1 font-mono text-xs text-indigo-ink">
                          lots {lots}
                        </div>
                      ) : null}
                      {line.article?.hsn_code ? (
                        <div className="mt-0.5 font-mono text-[11px] text-thread">
                          HSN {line.article.hsn_code}
                        </div>
                      ) : null}
                    </div>
                    <div className="font-mono text-base text-ink">
                      {line.metres.toFixed(1)}
                      <span className="text-xs text-ink-soft">m</span>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* BUYER NOTE */}
            {head.note ? (
              <blockquote className="rounded-xl border-l-2 border-indigo bg-cloth px-4 py-3 font-grotesk text-sm italic text-ink-soft">
                “{head.note}”
              </blockquote>
            ) : null}

            {/* MESSAGE THREAD (buyer-right / desk-left, consistent with the buyer thread) */}
            {messages.length > 0 ? (
              <section className="space-y-3">
                <h2 className="font-mono text-xs uppercase tracking-widest text-thread">
                  Conversation
                </h2>
                <div className="space-y-3 rounded-xl border border-selvedge bg-cloth p-4">
                  {messages.map((message) => (
                    <MessageBubble
                      key={message.id}
                      sender={message.sender === 'buyer' ? 'buyer' : 'desk'}
                      body={message.body}
                      timestamp={clockTime(message.created_at)}
                    />
                  ))}
                </div>
              </section>
            ) : null}
          </div>

          {/* ACTION PANEL */}
          <div className="space-y-5">
            <section className="space-y-3 rounded-xl border border-selvedge bg-cloth p-4">
              <h2 className="font-mono text-xs uppercase tracking-widest text-thread">
                Quote per metre
              </h2>
              <div className="space-y-2">
                {lines.map((line) => (
                  <div
                    key={line.article_no}
                    className="flex items-center justify-between gap-3"
                  >
                    <span className="font-mono text-sm text-ink">
                      {line.article_no}
                    </span>
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={rates[line.article_no] ?? ''}
                        onChange={(e) => setRate(line.article_no, e.target.value)}
                        placeholder="rate"
                        className="w-24 rounded-lg border border-selvedge bg-paper px-2 py-1.5 text-right font-mono text-sm text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
                      />
                      <span className="font-mono text-xs text-thread">/m</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="space-y-2">
              <label
                htmlFor="desk-reply"
                className="block font-mono text-[11px] uppercase tracking-widest text-thread"
              >
                Reply to buyer
              </label>
              <textarea
                id="desk-reply"
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                rows={4}
                placeholder="e.g. Holding 22 m from the main lot. Rate as below."
                className="w-full resize-none rounded-lg border border-selvedge bg-cloth p-3 font-grotesk text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
              />
            </section>

            {sendError ? (
              <p className="font-grotesk text-sm text-out">{sendError}</p>
            ) : null}
            {sent ? (
              <p className="font-grotesk text-sm text-avail">
                Quote sent — the buyer has it live.
              </p>
            ) : null}

            <div className="[&>button]:w-full">
              <PrimaryButton
                onClick={() => void sendQuote()}
                disabled={!composedBody || sending}
              >
                {sending ? 'Sending…' : 'Send quote'}
              </PrimaryButton>
            </div>

            <div className="space-y-1 border-t border-selvedge pt-4 [&>button]:w-full">
              <GhostButton onClick={convertToOrder}>
                Convert to FTO order
              </GhostButton>
              <p className="text-center font-mono text-[11px] text-thread">
                {ftoNote
                  ? 'Coming in a later phase (Phase 13).'
                  : `Syncs to FTO ERP · party ${ftoPartyNo}`}
              </p>
            </div>
          </div>
        </div>
      </div>
    </AdminShell>
  )
}

function CenteredShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 px-6 text-center">
      {children}
    </div>
  )
}

function BackLink({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 font-mono text-xs uppercase tracking-widest text-indigo hover:underline"
    >
      <ChevronLeft size={14} />
      Back to enquiries
    </button>
  )
}
