import { useEffect, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { ChevronLeft, X } from 'lucide-react'
import AdminShell from '../../../components/AdminShell'
import MessageBubble from '../../../components/MessageBubble'
import Timeline from '../../../components/Timeline'
import type { TimelineEvent } from '../../../components/Timeline'
import Swatch from '../../../components/Swatch'
import PrimaryButton from '../../../components/PrimaryButton'
import GhostButton from '../../../components/GhostButton'
import IconButton from '../../../components/IconButton'
import EnquiryStatusBadge from '../../../components/EnquiryStatusBadge'
import ProformaDownloadButton from '../../../components/ProformaDownloadButton'
import RequireAdmin from '../../../lib/require-admin'
import { useAuth } from '../../../lib/auth'
import { supabase } from '../../../lib/supabase'
import { statusEventLabel } from '../../../lib/enquiry-status'
import { clockTime, fullDateTime, relativeDate } from '../../../lib/format'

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
  wholesale_price?: number | null
  price_per_meter?: number | null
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

interface StatusEventRow {
  status: string
  note: string | null
  created_at: string
}

type Phase = 'loading' | 'notFound' | 'error' | 'ready'

/** Desk money: show the value, or an em dash when a price isn't set. */
function deskMoney(value: number | null | undefined): string {
  return value == null ? '—' : String(value)
}

/** Parse a desk-entered price to a non-negative number; blanks/garbage -> 0. */
function parsePrice(value: string | undefined): number {
  const n = Number.parseFloat((value ?? '').trim())
  return Number.isFinite(n) && n >= 0 ? n : 0
}

/** Round to 2dp for stored money / totals. */
function round2(n: number): number {
  return Math.round(n * 100) / 100
}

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
  const { user } = useAuth()
  const adminId = user?.id ?? null

  const [phase, setPhase] = useState<Phase>('loading')
  const [head, setHead] = useState<EnquiryHead | null>(null)
  const [partyName, setPartyName] = useState<string | null>(null)
  const [ftoPartyNo, setFtoPartyNo] = useState<string | null>(null)
  const [lines, setLines] = useState<ArticleLine[]>([])
  const [messages, setMessages] = useState<MessageRow[]>([])
  const [events, setEvents] = useState<StatusEventRow[]>([])
  // Whether a pending order already exists for this enquiry (blocks re-staging).
  const [pendingExists, setPendingExists] = useState(false)

  const [rates, setRates] = useState<Record<string, string>>({})
  const [reply, setReply] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)

  // Convert-to-FTO-order panel state.
  const [convertOpen, setConvertOpen] = useState(false)
  const [convertPrices, setConvertPrices] = useState<Record<string, string>>({})
  const [convertNote, setConvertNote] = useState('')
  const [converting, setConverting] = useState(false)
  const [convertError, setConvertError] = useState<string | null>(null)
  const [converted, setConverted] = useState(false)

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

      const [buyerRes, itemsRes, messagesRes, eventsRes, pendingRes] =
        await Promise.all([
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
          supabase
            .from('brixon_enquiry_status_events')
            .select('status, note, created_at')
            .eq('enquiry_id', id)
            .order('created_at', { ascending: true }),
          // Has this enquiry already been staged for FTO? Blocks double-conversion.
          supabase
            .from('brixon_pending_orders')
            .select('id')
            .eq('enquiry_id', id)
            .maybeSingle(),
        ])

      if (!active) return
      if (buyerRes.data) {
        setPartyName((buyerRes.data.party_name as string | null) ?? null)
        setFtoPartyNo((buyerRes.data.fto_party_no as string | null) ?? null)
      }
      setPendingExists(Boolean(pendingRes.data))
      setMessages((messagesRes.data ?? []) as MessageRow[])
      setEvents((eventsRes.data ?? []) as StatusEventRow[])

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

  // The enquiry is converted once it's 'ordered' or a pending order exists.
  const alreadyConverted = head?.status === 'ordered' || pendingExists

  const openConvert = () => {
    // Pre-fill each line's price from its wholesale price (desk can override).
    const init: Record<string, string> = {}
    for (const line of lines) {
      const wsp = line.article?.wholesale_price
      init[line.article_no] = wsp == null ? '' : String(wsp)
    }
    setConvertPrices(init)
    setConvertNote('')
    setConvertError(null)
    setConvertOpen(true)
  }

  const setConvertPrice = (articleNo: string, value: string) =>
    setConvertPrices((prev) => ({ ...prev, [articleNo]: value }))

  const grandTotal = lines.reduce(
    (sum, line) => sum + line.metres * parsePrice(convertPrices[line.article_no]),
    0,
  )

  const confirmConvert = async () => {
    if (converting || !head || !adminId) return
    setConverting(true)
    setConvertError(null)

    // Guard: never stage the same enquiry twice, even on a retry.
    const { data: existing, error: existErr } = await supabase
      .from('brixon_pending_orders')
      .select('id')
      .eq('enquiry_id', id)
      .maybeSingle()
    if (existErr) {
      setConvertError("Couldn't verify order status. Please try again.")
      setConverting(false)
      return
    }
    if (existing) {
      setPendingExists(true)
      setConvertError('This enquiry has already been converted.')
      setConverting(false)
      return
    }

    // 1. Stage the pending order — snapshot the party details as they stand now.
    const { data: order, error: orderErr } = await supabase
      .from('brixon_pending_orders')
      .insert({
        enquiry_id: id,
        buyer_id: head.buyer_id,
        fto_party_no: ftoPartyNo,
        party_name: partyName,
        status: 'pending',
        note: convertNote.trim() || null,
        created_by: adminId,
      })
      .select('id')
      .single()
    if (orderErr || !order) {
      setConvertError("Couldn't stage the order. Please try again.")
      setConverting(false)
      return
    }

    // 2. Stage the line items with the desk-confirmed prices + totals.
    const itemRows = lines.map((line) => {
      const price = parsePrice(convertPrices[line.article_no])
      return {
        pending_order_id: order.id,
        article_no: line.article_no,
        item_name: line.article?.name ?? line.article_no,
        metres: line.metres,
        wholesale_price: price,
        line_total: round2(line.metres * price),
      }
    })
    const { error: itemsErr } = await supabase
      .from('brixon_pending_order_items')
      .insert(itemRows)
    if (itemsErr) {
      // The order row now exists; block re-staging so retries don't duplicate.
      setPendingExists(true)
      setConvertError(
        'The order was staged but its lines failed to save. Please review.',
      )
      setConverting(false)
      return
    }

    // 3. Flip the enquiry to 'ordered' AFTER the handoff is fully written.
    const { error: statusErr } = await supabase.rpc('update_enquiry_status', {
      p_enquiry_id: id,
      p_new_status: 'ordered',
      p_note: 'Converted to FTO order',
    })
    if (statusErr) {
      setPendingExists(true)
      setConvertError('Order staged, but the enquiry status update failed.')
      setConverting(false)
      return
    }

    setHead((prev) => (prev ? { ...prev, status: 'ordered' } : prev))
    setPendingExists(true)
    setConverted(true)
    setConverting(false)
    setConvertOpen(false)
  }

  if (phase === 'loading') {
    return (
      <AdminShell eyebrow="Brixon Admin" title="Enquiry" activeTab="enquiries">
        <CenteredShell>
          <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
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

  const timelineEvents: TimelineEvent[] = events.map((event, i) => ({
    label: statusEventLabel(event.status),
    timestamp: fullDateTime(event.created_at),
    state: i === events.length - 1 ? 'current' : 'done',
  }))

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
        <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
          {partyName ?? '—'} · {ftoPartyNo ?? '—'} · {clockTime(head.created_at)}{' '}
          · {relativeDate(head.created_at)}
        </div>

        {/* HISTORY — full lifecycle with date + time */}
        {timelineEvents.length > 0 ? (
          <section className="space-y-3 border-t border-selvedge pt-5">
            <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              History
            </h2>
            <Timeline events={timelineEvents} />
          </section>
        ) : null}

        {/* PROFORMA — desk-side, only once the order is placed */}
        {head.status === 'ordered' ? (
          <ProformaDownloadButton orderRef={head.enquiry_ref} variant="ghost" />
        ) : null}

        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          {/* ARTICLE LINES */}
          <div className="space-y-4">
            <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              Article lines
            </h2>

            <div className="border-t border-selvedge [&>div:last-child]:border-b-0">
              {lines.map((line) => {
                const lots = (line.article?.lots ?? [])
                  .map(lotLabel)
                  .filter(Boolean)
                  .join(' ')
                return (
                  <div
                    key={line.article_no}
                    className="flex items-start gap-3 border-b border-selvedge px-1 py-3"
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
                      {/* Desk-only pricing to help quoting. */}
                      <div className="mt-1 font-mono text-xs text-ink-soft">
                        Rs. {deskMoney(line.article?.price_per_meter)}/mtr · WSP
                        Rs. {deskMoney(line.article?.wholesale_price)}
                      </div>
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
                <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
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
              <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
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
                      <span className="font-mono text-xs text-thread">Rs.</span>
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
              {alreadyConverted ? (
                <>
                  <GhostButton disabled>Already converted</GhostButton>
                  <p className="text-center font-mono text-[11px] text-thread">
                    Sent to FTO for processing.
                  </p>
                </>
              ) : (
                <>
                  <GhostButton
                    onClick={openConvert}
                    disabled={head.status !== 'quoted'}
                  >
                    Convert to FTO order
                  </GhostButton>
                  <p className="text-center font-mono text-[11px] text-thread">
                    {head.status === 'quoted'
                      ? `Stages a pending order · party ${ftoPartyNo ?? '—'}`
                      : 'Send a quote before converting.'}
                  </p>
                </>
              )}
              {converted ? (
                <p className="text-center font-grotesk text-sm text-avail">
                  Order sent to FTO for processing.
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {/* CONVERT-TO-FTO-ORDER PANEL */}
      {convertOpen ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
          <button
            type="button"
            aria-label="Cancel conversion"
            onClick={() => (converting ? undefined : setConvertOpen(false))}
            className="absolute inset-0 bg-ink/40"
          />
          <div className="relative z-10 flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-selvedge bg-paper shadow-xl sm:rounded-2xl">
            {/* HEADER */}
            <div className="flex items-center justify-between border-b border-selvedge px-5 py-4">
              <h2 className="font-fraunces text-lg text-ink">
                Convert to FTO order
              </h2>
              <IconButton
                icon={<X size={18} />}
                ariaLabel="Cancel"
                variant="ghost"
                onClick={() => setConvertOpen(false)}
              />
            </div>

            <div className="space-y-5 overflow-y-auto px-5 py-5">
              {/* PARTY */}
              <div className="rounded-xl border border-selvedge bg-cloth p-4">
                <div className="font-fraunces text-base text-ink">
                  {partyName ?? 'Unnamed party'}
                </div>
                <div className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
                  FTO party {ftoPartyNo ?? '—'}
                </div>
                {ftoPartyNo == null ? (
                  <p className="mt-2 font-grotesk text-sm text-out">
                    No FTO party linked for this buyer.
                  </p>
                ) : null}
              </div>

              {/* LINES */}
              <section className="space-y-2">
                <h3 className="font-mono text-[11px] uppercase tracking-widest text-thread">
                  Lines · desk-confirmed price
                </h3>
                {lines.map((line) => {
                  const price = parsePrice(convertPrices[line.article_no])
                  const lineTotal = round2(line.metres * price)
                  return (
                    <div
                      key={line.article_no}
                      className="rounded-xl border border-selvedge bg-cloth p-3"
                    >
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="font-mono text-sm font-bold text-ink">
                          {line.article_no}
                        </span>
                        <span className="font-mono text-sm text-ink">
                          {line.metres.toFixed(1)}
                          <span className="text-xs text-ink-soft">m</span>
                        </span>
                      </div>
                      <div className="truncate font-grotesk text-sm text-ink-soft">
                        {line.article?.name ?? 'Unknown article'}
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-1">
                          <span className="font-mono text-xs text-thread">
                            Rs.
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={convertPrices[line.article_no] ?? ''}
                            onChange={(e) =>
                              setConvertPrice(line.article_no, e.target.value)
                            }
                            placeholder="price"
                            className="w-24 rounded-lg border border-selvedge bg-paper px-2 py-1.5 text-right font-mono text-sm text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
                          />
                          <span className="font-mono text-xs text-thread">
                            /mtr
                          </span>
                        </div>
                        <span className="font-mono text-sm text-ink">
                          Rs. {lineTotal.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  )
                })}

                {/* GRAND TOTAL */}
                <div className="flex items-center justify-between border-t border-selvedge px-1 pt-3">
                  <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
                    Order total
                  </span>
                  <span className="font-mono text-base font-bold text-ink">
                    Rs. {round2(grandTotal).toFixed(2)}
                  </span>
                </div>
              </section>

              {/* NOTE */}
              <section className="space-y-2">
                <label
                  htmlFor="convert-note"
                  className="block font-mono text-[11px] uppercase tracking-widest text-thread"
                >
                  Note (optional)
                </label>
                <textarea
                  id="convert-note"
                  value={convertNote}
                  onChange={(e) => setConvertNote(e.target.value)}
                  rows={3}
                  placeholder="Anything FTO staff should know before accepting."
                  className="w-full resize-none rounded-lg border border-selvedge bg-cloth p-3 font-grotesk text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
                />
              </section>

              {convertError ? (
                <p className="font-grotesk text-sm text-out">{convertError}</p>
              ) : null}
            </div>

            {/* ACTIONS */}
            <div className="flex items-center gap-3 border-t border-selvedge px-5 py-4 [&>*]:flex-1 [&_button]:w-full">
              <GhostButton
                onClick={() => setConvertOpen(false)}
                disabled={converting}
              >
                Cancel
              </GhostButton>
              <PrimaryButton
                onClick={() => void confirmConvert()}
                disabled={converting || lines.length === 0}
              >
                {converting ? 'Sending…' : 'Create pending order'}
              </PrimaryButton>
            </div>
          </div>
        </div>
      ) : null}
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
