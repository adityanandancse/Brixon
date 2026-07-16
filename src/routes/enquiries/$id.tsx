import { useEffect, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { ChevronLeft, Send } from 'lucide-react'
import IconButton from '../../components/IconButton'
import MessageBubble from '../../components/MessageBubble'
import Timeline from '../../components/Timeline'
import type { TimelineEvent } from '../../components/Timeline'
import EnquiryStatusBadge from '../../components/EnquiryStatusBadge'
import RequireBuyer from '../../lib/require-buyer'
import { supabase } from '../../lib/supabase'
import { statusEventLabel } from '../../lib/enquiry-status'
import { clockTime, dateTimeLabel } from '../../lib/format'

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

  const [phase, setPhase] = useState<Phase>('loading')
  const [enquiry, setEnquiry] = useState<EnquiryHead | null>(null)
  const [events, setEvents] = useState<StatusEventRow[]>([])
  const [messages, setMessages] = useState<MessageRow[]>([])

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

      const [eventsRes, messagesRes] = await Promise.all([
        supabase
          .from('brixon_enquiry_status_events')
          .select('status, note, created_at')
          .eq('enquiry_id', id)
          .order('created_at', { ascending: true }),
        supabase
          .from('brixon_enquiry_messages')
          .select('id, sender, body, created_at')
          .eq('enquiry_id', id)
          .order('created_at', { ascending: true }),
      ])

      if (!active) return
      setEnquiry(head as EnquiryHead)
      setEvents((eventsRes.data ?? []) as StatusEventRow[])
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
        <span className="font-mono text-xs uppercase tracking-widest text-thread">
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
    timestamp: dateTimeLabel(event.created_at),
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
          <div className="flex-1">
            <div className="font-mono text-sm font-bold text-ink">
              {enquiry.enquiry_ref}
            </div>
          </div>
          <EnquiryStatusBadge status={enquiry.status} />
        </header>

        <main className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
          {/* STATUS TIMELINE */}
          {timelineEvents.length > 0 ? (
            <section className="rounded-xl border border-selvedge bg-cloth p-4">
              <Timeline events={timelineEvents} />
            </section>
          ) : null}

          {/* MESSAGES */}
          <section className="space-y-3">
            <h2 className="font-mono text-xs uppercase tracking-widest text-thread">
              Messages
            </h2>
            {messages.length === 0 ? (
              <p className="font-grotesk text-sm text-thread">
                No messages yet. Start the conversation with the desk.
              </p>
            ) : (
              <div className="space-y-3">
                {messages.map((message) => (
                  <MessageBubble
                    key={message.id}
                    sender={message.sender === 'buyer' ? 'buyer' : 'desk'}
                    body={message.body}
                    timestamp={clockTime(message.created_at)}
                  />
                ))}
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
            className="flex-1 rounded-lg border border-selvedge bg-cloth px-3 py-3 font-grotesk text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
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
