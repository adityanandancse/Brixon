import { useEffect, useMemo, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { ExternalLink, X } from 'lucide-react'
import AdminShell from '../../../components/AdminShell'
import PrimaryButton from '../../../components/PrimaryButton'
import GhostButton from '../../../components/GhostButton'
import IconButton from '../../../components/IconButton'
import RequireAdmin from '../../../lib/require-admin'
import { RequirePermission } from '../../../lib/require-permission'
import { supabase } from '../../../lib/supabase'
import { navigateToPath } from '../../../lib/nav'
import { relativeDate } from '../../../lib/format'

export const Route = createFileRoute('/admin/orders/')({
  component: AdminOrdersScreen,
})

/** A pending Brixon order as returned by brixon_list_orders. */
interface AdminOrder {
  pending_order_id: string
  status: 'pending' | 'on_hold' | 'rejected' | 'accepted'
  rejection_reason: string | null
  note: string | null
  fto_party_no: string | null
  party_name: string | null
  buyer_id: string | null
  enquiry_id: string | null
  accepted_order_id: string | null
  created_at: string
  enquiry_ref: string | null
  item_count: number
  order_total: number
}

type StatusFilter = 'all' | 'pending' | 'on_hold' | 'rejected' | 'accepted'

const STATUS_FILTERS: { key: StatusFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'on_hold', label: 'On hold' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'accepted', label: 'Accepted' },
]

const STATUS_META: Record<
  AdminOrder['status'],
  { label: string; dot: string }
> = {
  pending: { label: 'Pending', dot: 'bg-thread' },
  on_hold: { label: 'On hold', dot: 'bg-low' },
  rejected: { label: 'Rejected', dot: 'bg-out' },
  accepted: { label: 'Accepted', dot: 'bg-avail' },
}

/**
 * The FTO ERP base URL, where acceptance actually happens (Phase 13, the
 * /brixon-orders screen). Optional: when unset, the Accept action simply
 * instructs the desk where to go rather than linking to a broken URL.
 */
const ERP_URL = (import.meta.env.VITE_FTO_ERP_URL as string | undefined)?.replace(
  /\/+$/,
  '',
)

/** "6,250" — grouped rupees; whole amounts drop the decimals. */
function rupees(value: number): string {
  return value.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  })
}

/** Turn the RPC's coded errors into a calm, readable line for the desk. */
function orderErrorMessage(raw: string): string {
  if (raw.includes('not_admin')) {
    return 'You do not have permission to manage orders.'
  }
  if (raw.includes('order_not_found')) {
    return 'That order was not found — it may have changed.'
  }
  if (raw.includes('already_accepted')) {
    return 'That order was already accepted into FTO and can’t be changed here.'
  }
  if (raw.includes('order_rejected')) {
    return 'That order was rejected and can’t be held.'
  }
  return 'Couldn’t update the order. Please try again.'
}

function AdminOrdersScreen() {
  return (
    <RequireAdmin>
      <RequirePermission has={(p) => p.manage_orders} tab="orders" title="Orders">
        <AdminOrdersView />
      </RequirePermission>
    </RequireAdmin>
  )
}

function AdminOrdersView() {
  const navigate = useNavigate()

  const [orders, setOrders] = useState<AdminOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  // Filters — each change re-queries brixon_list_orders (debounced).
  const [status, setStatus] = useState<StatusFilter>('all')
  const [search, setSearch] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  // Per-row + bulk in-flight tracking.
  const [busyId, setBusyId] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkProgress, setBulkProgress] = useState<string | null>(null)

  // Modals: reject (single or bulk) needs a reason; accept points to FTO.
  const [rejectTarget, setRejectTarget] = useState<{
    ids: string[]
    label: string
  } | null>(null)
  const [acceptTarget, setAcceptTarget] = useState<AdminOrder | null>(null)

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      const { data, error: rpcError } = await supabase.rpc(
        'brixon_list_orders',
        {
          p_status: status === 'all' ? null : status,
          p_search: search.trim() || null,
          p_from: from || null,
          p_to: to || null,
        },
      )
      if (rpcError) throw new Error(rpcError.message)
      setOrders((data ?? []) as AdminOrder[])
      setSelected(new Set())
    } catch (err) {
      console.error('brixon_list_orders failed', err)
      setError('Couldn’t load orders. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  // Re-fetch when any filter changes; a short debounce keeps typing smooth.
  useEffect(() => {
    const timer = setTimeout(() => {
      void load()
    }, 250)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, search, from, to])

  // A row is actionable (hold/reject/accept + selectable) only while it is
  // pending or on hold — accepted and rejected orders are settled.
  const isActionable = (o: AdminOrder) =>
    o.status === 'pending' || o.status === 'on_hold'

  const selectableIds = useMemo(
    () => orders.filter(isActionable).map((o) => o.pending_order_id),
    [orders],
  )
  const allSelected =
    selectableIds.length > 0 && selectableIds.every((id) => selected.has(id))

  const toggleSelect = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const toggleSelectAll = () =>
    setSelected((prev) =>
      selectableIds.every((id) => prev.has(id))
        ? new Set()
        : new Set(selectableIds),
    )

  const openEnquiry = (o: AdminOrder) => {
    if (!o.enquiry_id) return
    navigateToPath(navigate, '/admin/enquiries/$id', { id: o.enquiry_id })
  }

  // HOLD / UNHOLD — a single order.
  const setHold = async (order: AdminOrder, hold: boolean) => {
    if (busyId) return
    setBusyId(order.pending_order_id)
    setNotice(null)
    try {
      const { error: rpcError } = await supabase.rpc('brixon_set_order_hold', {
        p_pending_order_id: order.pending_order_id,
        p_hold: hold,
      })
      if (rpcError) throw new Error(rpcError.message)
      setNotice(
        hold
          ? `Order ${order.enquiry_ref ?? ''} placed on hold.`
          : `Order ${order.enquiry_ref ?? ''} returned to pending.`,
      )
      await load()
    } catch (err) {
      console.error('brixon_set_order_hold failed', err)
      setNotice(orderErrorMessage(err instanceof Error ? err.message : String(err)))
    } finally {
      setBusyId(null)
    }
  }

  // REJECT — one reason applied to every id (single row or bulk selection).
  const runReject = async (ids: string[], reason: string) => {
    setBulkBusy(true)
    setNotice(null)
    let ok = 0
    let lastError: string | null = null
    for (let i = 0; i < ids.length; i++) {
      setBulkProgress(
        ids.length > 1 ? `Rejecting ${i + 1} of ${ids.length}…` : 'Rejecting…',
      )
      const { error: rpcError } = await supabase.rpc('brixon_reject_order', {
        p_pending_order_id: ids[i],
        p_reason: reason,
      })
      if (rpcError) {
        lastError = rpcError.message
        console.error('brixon_reject_order failed', ids[i], rpcError)
      } else {
        ok++
      }
    }
    setBulkBusy(false)
    setBulkProgress(null)
    setRejectTarget(null)
    if (ok === ids.length) {
      setNotice(ids.length === 1 ? 'Order rejected.' : `${ok} orders rejected.`)
    } else if (ok === 0) {
      setNotice(orderErrorMessage(lastError ?? ''))
    } else {
      setNotice(
        `${ok} of ${ids.length} rejected; ${ids.length - ok} could not be (e.g. already accepted).`,
      )
    }
    await load()
  }

  // BULK HOLD / UNHOLD — loop the toggle over the current selection.
  const runBulkHold = async (hold: boolean) => {
    const ids = [...selected]
    if (ids.length === 0 || bulkBusy) return
    setBulkBusy(true)
    setNotice(null)
    let ok = 0
    for (let i = 0; i < ids.length; i++) {
      setBulkProgress(
        `${hold ? 'Holding' : 'Unholding'} ${i + 1} of ${ids.length}…`,
      )
      const { error: rpcError } = await supabase.rpc('brixon_set_order_hold', {
        p_pending_order_id: ids[i],
        p_hold: hold,
      })
      if (rpcError) console.error('brixon_set_order_hold failed', ids[i], rpcError)
      else ok++
    }
    setBulkBusy(false)
    setBulkProgress(null)
    setNotice(
      ok === ids.length
        ? `${ok} orders ${hold ? 'placed on hold' : 'returned to pending'}.`
        : `${ok} of ${ids.length} updated.`,
    )
    await load()
  }

  const selectedCount = selected.size

  return (
    <AdminShell eyebrow="Brixon Admin" title="Orders" activeTab="orders">
      <div className="space-y-5">
        {/* FILTERS */}
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {STATUS_FILTERS.map(({ key, label }) => {
              const isActive = key === status
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatus(key)}
                  className={`rounded-full border px-3 py-1.5 font-mono text-xs uppercase tracking-widest transition ${
                    isActive
                      ? 'border-indigo bg-indigo text-cloth'
                      : 'border-selvedge bg-cloth text-ink-soft hover:bg-indigo-wash'
                  }`}
                >
                  {label}
                </button>
              )
            })}
          </div>

          <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
            <label className="block">
              <span className="mb-1.5 block font-grotesk text-xs text-thread">
                Search
              </span>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Order ref or party name"
                aria-label="Search orders"
                className="w-full rounded-lg border border-selvedge bg-cloth px-3 py-2.5 font-grotesk text-sm text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block font-grotesk text-xs text-thread">
                From
              </span>
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                aria-label="From date"
                className="w-full rounded-lg border border-selvedge bg-cloth px-3 py-2.5 font-mono text-sm text-ink focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block font-grotesk text-xs text-thread">
                To
              </span>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                aria-label="To date"
                className="w-full rounded-lg border border-selvedge bg-cloth px-3 py-2.5 font-mono text-sm text-ink focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
              />
            </label>
          </div>
        </div>

        {notice ? (
          <p className="rounded-lg border border-selvedge bg-cloth px-3 py-2 font-grotesk text-sm text-ink-soft">
            {notice}
          </p>
        ) : null}

        {/* BULK BAR */}
        {selectedCount > 0 ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-indigo/30 bg-indigo-wash px-4 py-3">
            <span className="font-mono text-xs uppercase tracking-widest text-indigo">
              {selectedCount} selected
            </span>
            <div className="flex flex-wrap gap-2">
              <RowButton
                disabled={bulkBusy}
                onClick={() =>
                  setRejectTarget({
                    ids: [...selected],
                    label: `${selectedCount} selected ${
                      selectedCount === 1 ? 'order' : 'orders'
                    }`,
                  })
                }
              >
                Reject selected
              </RowButton>
              <RowButton disabled={bulkBusy} onClick={() => void runBulkHold(true)}>
                Hold selected
              </RowButton>
              <RowButton
                disabled={bulkBusy}
                onClick={() => void runBulkHold(false)}
              >
                Unhold selected
              </RowButton>
            </div>
            {bulkProgress ? (
              <span className="font-mono text-xs text-indigo">{bulkProgress}</span>
            ) : (
              <button
                type="button"
                onClick={() => setSelected(new Set())}
                className="ml-auto font-mono text-[11px] uppercase tracking-widest text-thread transition hover:text-indigo"
              >
                Clear
              </button>
            )}
          </div>
        ) : null}

        {/* LIST */}
        {loading ? (
          <div className="py-16 text-center">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              Loading…
            </p>
          </div>
        ) : error ? (
          <div className="py-16 text-center">
            <p className="font-grotesk text-sm text-out">{error}</p>
          </div>
        ) : orders.length === 0 ? (
          <div className="py-16 text-center">
            <p className="font-grotesk text-sm text-thread">
              No orders match these filters.
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            {/* Select-all row, only when there are selectable orders. */}
            {selectableIds.length > 0 ? (
              <label className="flex min-h-[44px] cursor-pointer items-center gap-2 px-1">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleSelectAll}
                  aria-label="Select all actionable orders"
                  className="h-4 w-4 accent-indigo"
                />
                <span className="font-mono text-[11px] uppercase tracking-widest text-thread">
                  Select all pending / on hold
                </span>
              </label>
            ) : null}

            <div className="border-t border-selvedge">
              {orders.map((order) => (
                <OrderRow
                  key={order.pending_order_id}
                  order={order}
                  selectable={isActionable(order)}
                  selected={selected.has(order.pending_order_id)}
                  busy={busyId === order.pending_order_id || bulkBusy}
                  onToggle={() => toggleSelect(order.pending_order_id)}
                  onView={() => openEnquiry(order)}
                  onHold={(hold) => void setHold(order, hold)}
                  onReject={() =>
                    setRejectTarget({
                      ids: [order.pending_order_id],
                      label: `order ${order.enquiry_ref ?? ''}`.trim(),
                    })
                  }
                  onAccept={() => setAcceptTarget(order)}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {rejectTarget ? (
        <RejectReasonModal
          label={rejectTarget.label}
          count={rejectTarget.ids.length}
          busy={bulkBusy}
          progress={bulkProgress}
          onCancel={() => (bulkBusy ? undefined : setRejectTarget(null))}
          onConfirm={(reason) => void runReject(rejectTarget.ids, reason)}
        />
      ) : null}

      {acceptTarget ? (
        <AcceptNoticeModal
          order={acceptTarget}
          onClose={() => setAcceptTarget(null)}
        />
      ) : null}
    </AdminShell>
  )
}

// ---- ROW -------------------------------------------------------------------

function OrderStatusBadge({ status }: { status: AdminOrder['status'] }) {
  const meta = STATUS_META[status]
  return (
    <span className="inline-flex items-center gap-1.5 font-grotesk text-xs text-ink-soft">
      <span className={`h-2 w-2 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  )
}

function OrderRow({
  order,
  selectable,
  selected,
  busy,
  onToggle,
  onView,
  onHold,
  onReject,
  onAccept,
}: {
  order: AdminOrder
  selectable: boolean
  selected: boolean
  busy: boolean
  onToggle: () => void
  onView: () => void
  onHold: (hold: boolean) => void
  onReject: () => void
  onAccept: () => void
}) {
  const accepted = order.status === 'accepted'
  const rejected = order.status === 'rejected'

  return (
    <div className="flex items-start gap-3 border-b border-selvedge py-3.5">
      {/* Checkbox — only for actionable (pending / on hold) rows. */}
      <div className="pt-0.5">
        {selectable ? (
          <label className="relative flex cursor-pointer before:absolute before:-inset-[14px] before:content-['']">
            <input
              type="checkbox"
              checked={selected}
              onChange={onToggle}
              aria-label={`Select order ${order.enquiry_ref ?? ''}`}
              className="h-4 w-4 accent-indigo"
            />
          </label>
        ) : (
          <span className="inline-block h-4 w-4" aria-hidden />
        )}
      </div>

      <div className="min-w-0 flex-1 space-y-1.5">
        {/* Line 1 — ref + status */}
        <div className="flex items-center justify-between gap-3">
          <span className="font-mono text-sm font-bold text-ink">
            {order.enquiry_ref ?? '—'}
          </span>
          <OrderStatusBadge status={order.status} />
        </div>

        {/* Line 2 — party + items + total + date */}
        <div className="font-mono text-xs text-thread">
          <span className="text-ink-soft">
            {order.party_name ?? 'Unknown party'}
          </span>
          {' · '}
          {order.item_count} {order.item_count === 1 ? 'item' : 'items'}
          {' · '}
          <span className="text-ink">Rs. {rupees(order.order_total)}</span>
          {' · '}
          {relativeDate(order.created_at)}
        </div>

        {/* Settled context */}
        {accepted ? (
          <div className="font-mono text-[11px] uppercase tracking-widest text-avail">
            In FTO fulfillment
            {order.accepted_order_id ? ' · FTO order' : ''}
          </div>
        ) : null}
        {rejected && order.rejection_reason ? (
          <div className="font-grotesk text-xs text-out">
            Rejected — {order.rejection_reason}
          </div>
        ) : null}

        {/* Actions */}
        <div className="flex flex-wrap gap-2 pt-1">
          {order.enquiry_id ? (
            <RowButton onClick={onView}>View</RowButton>
          ) : null}
          {selectable ? (
            <>
              <RowButton
                disabled={busy}
                onClick={() => onHold(order.status !== 'on_hold')}
              >
                {order.status === 'on_hold' ? 'Unhold' : 'Hold'}
              </RowButton>
              <RowButton disabled={busy} onClick={onReject}>
                Reject
              </RowButton>
              <RowButton disabled={busy} onClick={onAccept} accent>
                Accept
              </RowButton>
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}

/** Small ledger-row action button; `accent` tints it toward the orange primary. */
function RowButton({
  children,
  onClick,
  disabled,
  accent,
}: {
  children: string
  onClick: () => void
  disabled?: boolean
  accent?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`rounded-lg border px-3 py-1.5 font-mono text-xs uppercase tracking-widest transition disabled:cursor-not-allowed disabled:opacity-40 ${
        accent
          ? 'border-orange bg-orange-soft text-orange-deep hover:bg-orange hover:text-cloth'
          : 'border-selvedge bg-paper text-ink-soft hover:bg-indigo-wash'
      }`}
    >
      {children}
    </button>
  )
}

// ---- MODALS ----------------------------------------------------------------

/** Collects a rejection reason for one order or a whole selection. */
function RejectReasonModal({
  label,
  count,
  busy,
  progress,
  onCancel,
  onConfirm,
}: {
  label: string
  count: number
  busy: boolean
  progress: string | null
  onCancel: () => void
  onConfirm: (reason: string) => void
}) {
  const [reason, setReason] = useState('')
  const valid = reason.trim().length > 0

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label="Cancel"
        onClick={onCancel}
        className="absolute inset-0 bg-ink/40"
      />
      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-t-2xl border border-selvedge bg-paper shadow-xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-selvedge px-5 py-4">
          <div>
            <h2 className="font-fraunces text-lg text-ink">Reject</h2>
            <div className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              {label || `${count} ${count === 1 ? 'order' : 'orders'}`}
            </div>
          </div>
          <IconButton
            icon={<X size={18} />}
            ariaLabel="Cancel"
            variant="ghost"
            onClick={onCancel}
            disabled={busy}
          />
        </div>

        <div className="space-y-3 px-5 py-5">
          <p className="font-grotesk text-sm text-ink-soft">
            {count === 1
              ? 'This rejects the order and cancels its enquiry. Give the buyer a reason.'
              : `This rejects all ${count} selected orders (skipping any already accepted) and cancels their enquiries. One reason applies to all.`}
          </p>
          <label className="block space-y-1.5">
            <span className="block font-grotesk text-sm text-ink-soft">
              Reason
            </span>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              placeholder="e.g. Stock committed elsewhere"
              className="w-full resize-none rounded-lg border border-selvedge bg-cloth p-3 font-grotesk text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
            />
          </label>
          {progress ? (
            <p className="font-mono text-xs text-thread">{progress}</p>
          ) : null}
        </div>

        <div className="flex items-center gap-3 border-t border-selvedge px-5 py-4 [&>*]:flex-1 [&_button]:w-full">
          <GhostButton onClick={onCancel} disabled={busy}>
            Cancel
          </GhostButton>
          <PrimaryButton
            onClick={() => onConfirm(reason.trim())}
            disabled={!valid || busy}
          >
            {busy ? 'Rejecting…' : 'Reject'}
          </PrimaryButton>
        </div>
      </div>
    </div>
  )
}

/**
 * Acceptance is single-sourced in the FTO ERP (Phase 13, /brixon-orders). This
 * modal points the desk there rather than reimplementing the accept-into-FTO
 * flow; it opens the ERP screen when a base URL is configured.
 */
function AcceptNoticeModal({
  order,
  onClose,
}: {
  order: AdminOrder
  onClose: () => void
}) {
  const openErp = () => {
    if (!ERP_URL) return
    window.open(`${ERP_URL}/brixon-orders`, '_blank', 'noopener,noreferrer')
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-ink/40"
      />
      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-t-2xl border border-selvedge bg-paper shadow-xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-selvedge px-5 py-4">
          <div>
            <h2 className="font-fraunces text-lg text-ink">Accept order</h2>
            <div className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              {order.enquiry_ref ?? '—'}
            </div>
          </div>
          <IconButton
            icon={<X size={18} />}
            ariaLabel="Close"
            variant="ghost"
            onClick={onClose}
          />
        </div>

        <div className="space-y-3 px-5 py-5">
          <p className="font-grotesk text-sm text-ink-soft">
            Accepting creates the real FTO order. That happens in the FTO order
            screen — open{' '}
            <span className="font-mono text-ink">Brixon Orders</span> in the FTO
            ERP and accept it there. From that point the FTO pipeline owns
            fulfillment.
          </p>
          <p className="font-grotesk text-xs text-thread">
            {ERP_URL
              ? 'This opens the FTO Brixon Orders screen in a new tab.'
              : 'Ask the desk lead for the FTO ERP address (Brixon Orders screen) to complete acceptance.'}
          </p>
        </div>

        <div className="flex items-center gap-3 border-t border-selvedge px-5 py-4 [&>*]:flex-1 [&_button]:w-full">
          <GhostButton onClick={onClose}>Close</GhostButton>
          {ERP_URL ? (
            <PrimaryButton
              onClick={openErp}
              icon={<ExternalLink size={16} />}
            >
              Open FTO order screen
            </PrimaryButton>
          ) : null}
        </div>
      </div>
    </div>
  )
}
