import { useEffect, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { ChevronLeft, Send } from 'lucide-react'
import IconButton from '../../components/IconButton'
import MessageBubble from '../../components/MessageBubble'
import Timeline from '../../components/Timeline'
import type { TimelineEvent } from '../../components/Timeline'
import EnquiryStatusBadge from '../../components/EnquiryStatusBadge'
import ProformaDownloadButton from '../../components/ProformaDownloadButton'
import RequireBuyer from '../../lib/require-buyer'
import { useAuth } from '../../lib/auth'
import { supabase } from '../../lib/supabase'
import { statusEventLabel } from '../../lib/enquiry-status'
import { clockTime, dateTimeLabel, fullDateTime } from '../../lib/format'

export const Route = createFileRoute('/enquiries/$id')({
  component: EnquiryThreadScreen,
})

interface EnquiryHead {
  enquiry_ref: string
  status: string
  note: string | null
}

interface StatusEventRow {
  status: string
  note: string | null
  created_at: string
}

interface ItemRow {
  article_no: string
  metres: number
}

interface MessageRow {
  id: string
  sender: string
  body: string
  created_at: string
}

type Phase = 'loading' | 'notFound' | 'error' | 'ready'

function EnquiryThreadScreen() {
  return (
    <RequireBuyer>
      <EnquiryThreadView />
    </RequireBuyer>
  )
}

function EnquiryThreadView() {
  const navigate = useNavigate()
  const { id } = Route.useParams()
  const { identity } = useAuth()
  const buyerId = identity?.kind === 'buyer' ? identity.buyerId : null

  const [phase, setPhase] = useState<Phase>('loading')
  const [enquiry, setEnquiry] = useState<EnquiryHead | null>(null)
  const [events, setEvents] = useState<StatusEventRow[]>([])
  const [items, setItems] = useState<ItemRow[]>([])
  const [messages, setMessages] = useState<MessageRow[]>([])
  const [cancelReason, setCancelReason] = useState<string | null>(null)

  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)

  // Initial load: the enquiry head, its status timeline, and its messages.
  useEffect(() => {
    let active = true
    setPhase('loading')

    const load = async () => {
      // RLS returns nothing if this enquiry isn't the buyer's own.
      const { data: head, error } = await supabase
        .from('brixon_enquiries')
        .select('enquiry_ref, status, note')
        .eq('id', id)
        .maybeSingle()

      if (!active) return
      if (error) {
        setPhase('error')
        return
      }
      if (!head) {
        setPhase('notFound')
        return
      }

      const [eventsRes, itemsRes, messagesRes] = await Promise.all([
        supabase
          .from('brixon_enquiry_status_events')
          .select('status, note, created_at')
          .eq('enquiry_id', id)
          .order('created_at', { ascending: true }),
        supabase
          .from('brixon_enquiry_items')
          .select('article_no, metres')
          .eq('enquiry_id', id)
          .order('article_no', { ascending: true }),
        supabase
          .from('brixon_enquiry_messages')
          .select('id, sender, body, created_at')
          .eq('enquiry_id', id)
          .order('created_at', { ascending: true }),
      ])

      if (!active) return
      setEnquiry(head as EnquiryHead)
      setEvents((eventsRes.data ?? []) as StatusEventRow[])
      setItems((itemsRes.data ?? []) as ItemRow[])
      setMessages((messagesRes.data ?? []) as MessageRow[])
      setPhase('ready')

      // Mark the desk's messages as read now that they're on screen.
      void supabase.rpc('mark_enquiry_read', { p_enquiry_id: id })
    }

    void load()
    return () => {
      active = false
    }
  }, [id])

  // Realtime: the desk's replies and status changes appear without a refresh.
  useEffect(() => {
    const channel = supabase
      .channel(`enquiry:${id}`)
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
          void supabase.rpc('mark_enquiry_read', { p_enquiry_id: id })
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'brixon_enquiry_status_events',
          filter: `enquiry_id=eq.${id}`,
        },
        (payload) => {
          const row = payload.new as StatusEventRow
          setEvents((prev) =>
            prev.some(
              (e) => e.created_at === row.created_at && e.status === row.status,
            )
              ? prev
              : [...prev, row],
          )
          setEnquiry((prev) => (prev ? { ...prev, status: row.status } : prev))
        },
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [id])

  // When the order has been cancelled (the desk rejected it), surface the
  // reason if one was given. The pending order carries buyer_id, so we scope
  // the read to this buyer's own row — the firewall holds regardless of the
  // exact RLS policy. If RLS blocks buyers from this table (error or empty
  // result), we simply show the cancelled notice without a reason.
  useEffect(() => {
    if (!buyerId || enquiry?.status !== 'cancelled') return
    let active = true
    void supabase
      .from('brixon_pending_orders')
      .select('status, rejection_reason')
      .eq('enquiry_id', id)
      .eq('buyer_id', buyerId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active || error || !data) return
        const reason = (data.rejection_reason as string | null) ?? null
        if (reason && reason.trim() !== '') setCancelReason(reason.trim())
      })
    return () => {
      active = false
    }
  }, [id, enquiry?.status, buyerId])

  const send = async () => {
    const body = draft.trim()
    if (!body || sending) return
    setSending(true)
    // Messages are sent via the RPC, never inserted directly. The buyer's own
    // message arrives back through the realtime subscription (deduped by id).
    const { error } = await supabase.rpc('send_enquiry_message', {
      p_enquiry_id: id,
      p_body: body,
    })
    if (!error) setDraft('')
    setSending(false)
  }

  if (phase === 'loading') {
    return (
      <CenteredShell>
        <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
          Loading…
        </span>
      </CenteredShell>
    )
  }

  if (phase === 'notFound') {
    return (
      <CenteredShell>
        <h1 className="font-fraunces text-xl text-ink">Enquiry not found</h1>
        <BackLink onClick={() => void navigate({ to: '/enquiries' })} />
      </CenteredShell>
    )
  }

  if (phase === 'error' || !enquiry) {
    return (
      <CenteredShell>
        <p className="font-grotesk text-sm text-out">
          Couldn't load this enquiry. Please try again.
        </p>
        <BackLink onClick={() => void navigate({ to: '/enquiries' })} />
      </CenteredShell>
    )
  }

  const timelineEvents: TimelineEvent[] = events.map((event, i) => ({
    label: statusEventLabel(event.status),
    timestamp: fullDateTime(event.created_at),
    state: i === events.length - 1 ? 'current' : 'done',
  }))
  if (enquiry.status === 'quoted') {
    timelineEvents.push({ label: 'Awaiting your confirmation', state: 'pending' })
  }

  return (
    <div className="min-h-screen bg-paper">
      <div className="mx-auto flex min-h-screen max-w-md flex-col">
        {/* HEADER */}
        <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-selvedge bg-paper px-4 py-3">
          <IconButton
            icon={<ChevronLeft size={20} />}
            ariaLabel="Back to enquiries"
            variant="ghost"
            onClick={() => void navigate({ to: '/enquiries' })}
          />
          <div className="min-w-0 flex-1">
            <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-thread">
              Enquiry
            </div>
            <div className="truncate font-mono text-sm font-bold tracking-wide text-ink">
              {enquiry.enquiry_ref}
            </div>
          </div>
          <EnquiryStatusBadge status={enquiry.status} />
        </header>

        <main className="flex-1 space-y-8 overflow-y-auto px-5 py-6">
          {/* CANCELLED — calm notice when the desk has cancelled the order */}
          {enquiry.status === 'cancelled' ? (
            <section className="overflow-hidden rounded-xl border border-selvedge bg-cloth">
              <div className="space-y-2 border-l-2 border-out px-4 py-4">
                <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-out">
                  Cancelled
                </div>
                <p className="font-grotesk text-sm leading-relaxed text-ink-soft">
                  This order was cancelled.
                </p>
                {cancelReason ? (
                  <p className="font-grotesk text-sm leading-relaxed text-ink">
                    <span className="text-thread">Reason: </span>
                    {cancelReason}
                  </p>
                ) : null}
              </div>
            </section>
          ) : null}

          {/* ITEMS — what was requested + how much */}
          {items.length > 0 ? (
            <section className="space-y-3">
              <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
                Items
              </h2>
              <dl className="border-t border-selvedge">
                {items.map((item) => (
                  <div
                    key={item.article_no}
                    className="flex items-baseline justify-between gap-4 border-b border-selvedge py-2.5"
                  >
                    <dt className="font-mono text-sm font-bold tracking-wide text-ink">
                      {item.article_no}
                    </dt>
                    <dd className="font-mono text-sm text-ink">
                      {item.metres.toFixed(1)} m
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}

          {/* PROFORMA — only once the order is placed */}
          {enquiry.status === 'ordered' ? (
            <ProformaDownloadButton orderRef={enquiry.enquiry_ref} variant="ghost" />
          ) : null}

          {/* STATUS TIMELINE */}
          {timelineEvents.length > 0 ? (
            <section className="space-y-3">
              <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
                Progress
              </h2>
              <Timeline events={timelineEvents} />
            </section>
          ) : null}

          {/* CORRESPONDENCE */}
          <section className="space-y-4 border-t border-selvedge pt-6">
            <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              Correspondence
            </h2>
            {messages.length === 0 ? (
              <p className="py-6 text-center font-grotesk text-sm text-thread">
                No messages yet. Start the conversation with the desk.
              </p>
            ) : (
              <div className="space-y-4">
                {messages.map((message) => {
                  const sender = message.sender === 'buyer' ? 'buyer' : 'desk'
                  const quote =
                    sender === 'desk' ? parseQuote(message.body) : null
                  if (quote) {
                    return (
                      <QuoteCard
                        key={message.id}
                        prose={quote.prose}
                        lines={quote.lines}
                        timestamp={dateTimeLabel(message.created_at)}
                      />
                    )
                  }
                  return (
                    <MessageBubble
                      key={message.id}
                      sender={sender}
                      body={message.body}
                      timestamp={clockTime(message.created_at)}
                    />
                  )
                })}
              </div>
            )}
          </section>
        </main>

        {/* COMPOSER */}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void send()
          }}
          className="sticky bottom-0 flex items-center gap-2 border-t border-selvedge bg-paper px-4 py-3"
        >
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Message the desk…"
            className="flex-1 rounded-lg border border-selvedge bg-cloth px-4 py-3 font-grotesk text-sm text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
          />
          <button
            type="submit"
            disabled={!draft.trim() || sending}
            aria-label="Send message"
            className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-lg bg-indigo text-cloth transition hover:bg-indigo-ink disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Send size={18} />
          </button>
        </form>
      </div>
    </div>
  )
}

function CenteredShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-paper px-6 text-center">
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

interface QuoteLine {
  articleNo: string
  rate: string
}

/**
 * The desk sends a quote inside the thread as
 * "…optional note…\n\nQuote: <article> · <rate>/m, <article> · <rate>/m".
 * Pull that shape out of the message body so the buyer reads it as a priced
 * block rather than a line of chat. Presentation only — the message itself is
 * unchanged; this just decides how to render it.
 */
function parseQuote(
  body: string,
): { prose: string; lines: QuoteLine[] } | null {
  const marker = body.search(/quote:/i)
  if (marker === -1) return null

  const prose = body.slice(0, marker).trim()
  const listing = body.slice(marker).replace(/quote:/i, '').split('\n')[0]
  const lines: QuoteLine[] = listing
    .split(',')
    .map((seg) => seg.trim())
    .filter(Boolean)
    .map((seg) => {
      const match = seg.match(/^(.+?)\s*·\s*(.+?)\s*\/\s*m$/i)
      return match
        ? { articleNo: match[1].trim(), rate: match[2].trim() }
        : { articleNo: seg, rate: '' }
    })

  return lines.length > 0 ? { prose, lines } : null
}

/**
 * The quote moment — the key event in the thread. A calm cloth panel with a
 * single orange accent rule; the quoted lines read as a mono priced ledger.
 */
function QuoteCard({
  prose,
  lines,
  timestamp,
}: {
  prose: string
  lines: QuoteLine[]
  timestamp: string
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-selvedge bg-cloth">
      <div className="space-y-3 border-l-2 border-orange px-4 py-4">
        <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-orange-deep">
          Quote · from the desk
        </div>

        {prose ? (
          <p className="font-grotesk text-sm leading-relaxed text-ink-soft">
            {prose}
          </p>
        ) : null}

        <dl className="border-t border-selvedge [&>div:last-child]:border-b-0">
          {lines.map((line) => (
            <div
              key={line.articleNo}
              className="flex items-baseline justify-between gap-4 border-b border-selvedge py-2.5"
            >
              <dt className="font-mono text-sm uppercase tracking-wide text-ink">
                {line.articleNo}
              </dt>
              <dd className="font-mono text-sm text-ink">
                {line.rate ? `Rs. ${line.rate} / m` : '—'}
              </dd>
            </div>
          ))}
        </dl>

        <div className="font-mono text-[11px] tracking-wide text-thread">
          Desk · {timestamp}
        </div>
      </div>
    </div>
  )
}
