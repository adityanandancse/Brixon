import { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Plus } from 'lucide-react'
import StatusPill from './StatusPill'
import type { StockStatus } from './StatusPill'
import PrimaryButton from './PrimaryButton'
import GhostButton from './GhostButton'
import { supabase } from '../lib/supabase'
import { useBuyerAccess, canOrder, ORDER_BLOCKED_NOTE } from '../lib/buyer-access'
import { ARTICLE_UNAVAILABLE_MESSAGE, isArticleHiddenError } from '../lib/order-errors'

/** Raw entry from brixon_bulk_lookup — `found` gates the optional fields. */
interface BulkLookupEntry {
  article_no: string
  found: boolean
  name?: string
  status?: string
  total_metres?: number
  lot_count?: number
  is_priced?: boolean
  wholesale_price?: number | null
}

/** A found article, normalised for rendering + submit. */
interface FoundArticle {
  article_no: string
  name: string
  status: StockStatus
  total_metres: number
  lot_count: number
  is_priced: boolean
  wholesale_price: number | null
}

type Phase = 'entry' | 'checking' | 'results'

/**
 * The lookup already speaks the pill's vocabulary; older 'low'/'out' values are
 * mapped to their successors, and anything unknown falls back to sold out.
 */
function toStockStatus(value: string | undefined): StockStatus {
  if (value === 'in_stock') return 'in_stock'
  if (value === 'held' || value === 'low') return 'held'
  return 'sold_out'
}

/**
 * Bulk mode — enter several article numbers, check them in one shot, then
 * select rows + metres and submit. Priced selections become a direct order;
 * unpriced selections become an enquiry; a mix does both. Only buyer-safe
 * fields from the RPCs are ever shown.
 */
export default function BulkMode() {
  const navigate = useNavigate()

  // View-only / invited buyers can browse + enquire but not place direct
  // orders; priced selections are blocked for them (enquiry-only still works).
  const { status: access } = useBuyerAccess()
  const allowOrder = canOrder(access)

  const [phase, setPhase] = useState<Phase>('entry')
  // Article-number entry boxes — six to start, grows two at a time.
  const [boxes, setBoxes] = useState<string[]>(['', '', '', '', '', ''])
  const [checkError, setCheckError] = useState<string | null>(null)

  const [results, setResults] = useState<FoundArticle[]>([])
  const [notFound, setNotFound] = useState<string[]>([])
  const [selection, setSelection] = useState<Record<string, boolean>>({})
  const [quantities, setQuantities] = useState<Record<string, string>>({})
  const [note, setNote] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const setBox = (i: number, value: string) =>
    setBoxes((prev) => prev.map((b, idx) => (idx === i ? value : b)))

  const addRow = () => setBoxes((prev) => [...prev, '', ''])

  const hasAnyEntry = boxes.some((b) => b.trim() !== '')

  const checkArticles = async () => {
    // Non-empty, trimmed, de-duplicated article numbers.
    const values = Array.from(
      new Set(boxes.map((b) => b.trim()).filter(Boolean)),
    )
    if (values.length === 0) return

    setPhase('checking')
    setCheckError(null)

    const { data, error: rpcError } = await supabase.rpc('brixon_bulk_lookup', {
      p_article_nos: values,
    })

    if (rpcError) {
      setCheckError("Couldn't check those articles. Please try again.")
      setPhase('entry')
      return
    }

    const entries = (data ?? []) as BulkLookupEntry[]
    const found: FoundArticle[] = entries
      .filter((e) => e.found)
      .map((e) => ({
        article_no: e.article_no,
        name: e.name ?? 'Unnamed article',
        status: toStockStatus(e.status),
        total_metres: e.total_metres ?? 0,
        lot_count: e.lot_count ?? 0,
        is_priced: e.is_priced === true,
        wholesale_price: e.wholesale_price ?? null,
      }))
    const missing = entries.filter((e) => !e.found).map((e) => e.article_no)

    setResults(found)
    setNotFound(missing)
    setPhase('results')
  }

  const toggleSelect = (articleNo: string, next: boolean) =>
    setSelection((prev) => ({ ...prev, [articleNo]: next }))

  const setQty = (articleNo: string, value: string) =>
    setQuantities((prev) => ({ ...prev, [articleNo]: value }))

  const selectedRows = results.filter((r) => selection[r.article_no])
  const anyUnpricedSelected = selectedRows.some((r) => !r.is_priced)
  const anyPricedSelected = selectedRows.some((r) => r.is_priced)

  // Priced items become a direct order, which view-only/invited buyers can't
  // place. Enquiry-only selections (all unpriced) stay allowed.
  const orderBlocked = !allowOrder && anyPricedSelected

  const rowQtyValid = (articleNo: string) => {
    const raw = quantities[articleNo] ?? ''
    const n = Number(raw)
    return raw.trim() !== '' && Number.isFinite(n) && n > 0
  }

  const canSubmit =
    selectedRows.length > 0 &&
    selectedRows.every((r) => rowQtyValid(r.article_no)) &&
    !orderBlocked

  const addSelected = async () => {
    if (!canSubmit || submitting) return
    setSubmitting(true)
    setError(null)

    const priced = selectedRows
      .filter((r) => r.is_priced)
      .map((r) => ({
        article_no: r.article_no,
        metres: Number(quantities[r.article_no]),
      }))
    const unpriced = selectedRows
      .filter((r) => !r.is_priced)
      .map((r) => ({
        article_no: r.article_no,
        metres: Number(quantities[r.article_no]),
      }))

    let orderOutcome: {
      order_ref: string
      item_count: number
      grand_total: number
      saved: number
      discount_count: number
    } | null = null
    let enquiryOutcome: { enquiry_id: string; count: number } | null = null

    // PRICED → a direct order. Do this first; if it fails, nothing is
    // submitted yet, so a retry is safe.
    if (priced.length > 0) {
      const { data, error: orderErr } = await supabase.rpc(
        'place_bulk_direct_order',
        { p_items: priced },
      )
      if (orderErr || !data) {
        setError(
          isArticleHiddenError(orderErr?.message)
            ? ARTICLE_UNAVAILABLE_MESSAGE
            : "Couldn't place your order. Please try again.",
        )
        setSubmitting(false)
        return
      }
      const r = data as {
        order_ref: string
        item_count: number
        grand_total: number
        lines?: Array<{
          metres: number
          base_rate: number | null
          discount_pct: number | null
          rate: number
        }>
      }
      // The grand total is already discounted; tally the total saved and how
      // many lines were discounted so the confirmation can note it.
      const lines = r.lines ?? []
      const discountedLines = lines.filter(
        (l) =>
          l.discount_pct != null &&
          l.discount_pct > 0 &&
          l.base_rate != null &&
          l.base_rate > l.rate,
      )
      const saved = discountedLines.reduce(
        (sum, l) => sum + (l.base_rate! - l.rate) * l.metres,
        0,
      )
      orderOutcome = {
        order_ref: r.order_ref,
        item_count: r.item_count,
        grand_total: r.grand_total,
        saved,
        discount_count: discountedLines.length,
      }
    }

    // UNPRICED → an enquiry. If the order above already succeeded but this
    // fails, surface it clearly and drop the ordered rows so a retry only
    // re-sends the enquiry items (never re-ordering the priced ones).
    if (unpriced.length > 0) {
      const { data, error: enquiryErr } = await supabase.rpc(
        'submit_brixon_enquiry',
        { p_items: unpriced, p_notes: note.trim() || null },
      )
      if (enquiryErr || !data) {
        const hidden = isArticleHiddenError(enquiryErr?.message)
        if (orderOutcome) {
          setError(
            hidden
              ? `Your order ${orderOutcome.order_ref} was placed. ${ARTICLE_UNAVAILABLE_MESSAGE}`
              : `Your order ${orderOutcome.order_ref} was placed, but the enquiry items couldn't be added. Please try those again.`,
          )
          const orderedNos = new Set(priced.map((p) => p.article_no))
          setSelection((prev) => {
            const next = { ...prev }
            for (const no of orderedNos) delete next[no]
            return next
          })
          setResults((prev) => prev.filter((row) => !orderedNos.has(row.article_no)))
        } else {
          setError(
            hidden
              ? ARTICLE_UNAVAILABLE_MESSAGE
              : "Couldn't submit your enquiry. Please try again.",
          )
        }
        setSubmitting(false)
        return
      }
      enquiryOutcome = { enquiry_id: data as string, count: unpriced.length }
    }

    // Both parts (whichever applied) succeeded — carry the outcome to the
    // bulk confirmation screen.
    void navigate({
      to: '/order/bulk-confirmed',
      search: {
        order_ref: orderOutcome?.order_ref,
        order_count: orderOutcome?.item_count,
        order_total: orderOutcome?.grand_total,
        order_saved: orderOutcome?.saved,
        order_discount_count: orderOutcome?.discount_count,
        enquiry_id: enquiryOutcome?.enquiry_id,
        enquiry_count: enquiryOutcome?.count,
      },
    })
  }

  // ---- CHECKING --------------------------------------------------------
  if (phase === 'checking') {
    return (
      <section className="space-y-4">
        <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
          Checking articles…
        </h2>
        <div className="border-t border-selvedge [&>div:last-child]:border-b-0">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="flex items-center gap-3 border-b border-selvedge py-3"
            >
              <div className="h-4 w-4 flex-shrink-0 animate-pulse rounded bg-selvedge/60" />
              <div className="min-w-0 flex-1 space-y-2.5">
                <div className="h-4 w-1/3 animate-pulse rounded bg-selvedge/60" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-selvedge/40" />
              </div>
              <div className="h-10 w-20 animate-pulse rounded-lg bg-selvedge/40" />
            </div>
          ))}
        </div>
      </section>
    )
  }

  // ---- RESULTS ---------------------------------------------------------
  if (phase === 'results') {
    return (
      <div className="space-y-6">
        {notFound.length > 0 ? (
          <p className="font-mono text-[11px] uppercase tracking-[0.15em] text-out">
            Not found: {notFound.join(', ')}
          </p>
        ) : null}

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              {results.length} {results.length === 1 ? 'article' : 'articles'} ·
              select + set metres
            </h2>
            <button
              type="button"
              onClick={() => setPhase('entry')}
              className="-mr-1 px-1 py-0.5 font-mono text-[10px] uppercase tracking-widest text-thread transition-colors hover:text-indigo"
            >
              Edit list
            </button>
          </div>

          {results.length === 0 ? (
            <div className="py-12 text-center">
              <p className="font-grotesk text-sm text-ink-soft">
                None of those article numbers matched.
              </p>
            </div>
          ) : (
            <div className="border-t border-selvedge [&>div:last-child]:border-b-0">
              {results.map((row) => {
                const selected = Boolean(selection[row.article_no])
                return (
                  <div
                    key={row.article_no}
                    className="flex items-start gap-3 border-b border-selvedge py-3"
                  >
                    <label className="relative mt-1 flex flex-shrink-0 cursor-pointer before:absolute before:-inset-[14px] before:content-['']">
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={(e) =>
                          toggleSelect(row.article_no, e.target.checked)
                        }
                        aria-label={`Select ${row.article_no}`}
                        className="h-4 w-4 accent-indigo"
                      />
                    </label>
                    <div className="min-w-0 flex-1">
                      <div className="font-mono text-sm font-bold text-ink">
                        {row.article_no}
                      </div>
                      <div className="truncate font-grotesk text-sm text-ink-soft">
                        {row.name}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <StatusPill status={row.status} />
                        <span className="font-mono text-[11px] text-thread">
                          {row.total_metres.toFixed(1)} m available
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-shrink-0 items-center gap-1">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={quantities[row.article_no] ?? ''}
                        onChange={(e) => setQty(row.article_no, e.target.value)}
                        placeholder="0"
                        aria-label={`Metres for ${row.article_no}`}
                        disabled={!selected}
                        className="h-11 w-20 rounded-lg border border-selvedge bg-cloth px-2 text-right font-mono text-base text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30 disabled:opacity-50"
                      />
                      <span className="font-mono text-xs text-thread">m</span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        {/* NOTE — only relevant when an unpriced item is being enquired */}
        {anyUnpricedSelected ? (
          <section className="space-y-2">
            <label
              htmlFor="bulk-note"
              className="block font-mono text-[11px] uppercase tracking-[0.2em] text-thread"
            >
              Note for the desk · optional
            </label>
            <textarea
              id="bulk-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={3}
              placeholder="e.g. Need delivery before month-end"
              className="w-full resize-none rounded-lg border border-selvedge bg-cloth p-3 font-grotesk text-base text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
            />
          </section>
        ) : null}

        {error ? (
          <p className="font-grotesk text-sm text-out">{error}</p>
        ) : null}

        {orderBlocked ? (
          <p className="rounded-lg border border-selvedge bg-cloth px-3 py-2 font-grotesk text-sm text-ink-soft">
            {ORDER_BLOCKED_NOTE} Priced items can’t be ordered
            {anyUnpricedSelected ? '; select only unpriced items to enquire' : ''}.
          </p>
        ) : null}

        <div className="[&>button]:w-full">
          <PrimaryButton
            onClick={() => void addSelected()}
            disabled={!canSubmit || submitting}
          >
            {submitting ? 'Submitting…' : 'Add selected'}
          </PrimaryButton>
        </div>
      </div>
    )
  }

  // ---- ENTRY -----------------------------------------------------------
  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
          Bulk entry
        </h2>
        <p className="font-grotesk text-sm text-ink-soft">
          Enter several article numbers, then check them all at once.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {boxes.map((val, i) => (
          <input
            key={i}
            type="text"
            inputMode="numeric"
            value={val}
            onChange={(e) => setBox(i, e.target.value)}
            placeholder="Article no."
            aria-label={`Article number ${i + 1}`}
            className="h-12 rounded-lg border border-selvedge bg-cloth px-3 font-mono text-base text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
          />
        ))}
      </div>

      <div className="[&>button]:w-full">
        <GhostButton onClick={addRow} icon={<Plus size={16} />}>
          Add more
        </GhostButton>
      </div>

      {checkError ? (
        <p className="font-grotesk text-sm text-out">{checkError}</p>
      ) : null}

      <div className="[&>button]:w-full">
        <PrimaryButton onClick={() => void checkArticles()} disabled={!hasAnyEntry}>
          Check articles
        </PrimaryButton>
      </div>
    </div>
  )
}
