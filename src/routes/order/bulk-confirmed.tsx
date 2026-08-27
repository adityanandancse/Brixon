import { createFileRoute, useNavigate } from '@tanstack/react-router'
import PrimaryButton from '../../components/PrimaryButton'
import GhostButton from '../../components/GhostButton'
import ProformaDownloadButton from '../../components/ProformaDownloadButton'
import RequireBuyer from '../../lib/require-buyer'

/**
 * The bulk outcome arrives via search params — we navigate here after the bulk
 * submit resolves, carrying whichever of the two outcomes happened (a direct
 * order for priced items, an enquiry for unpriced items, or both). Numbers can
 * arrive as strings through the URL, so coerce; missing fields mean that
 * outcome didn't happen.
 */
interface BulkConfirmedSearch {
  order_ref?: string
  order_count?: number
  order_total?: number
  order_saved?: number
  order_discount_count?: number
  enquiry_count?: number
  enquiry_id?: string
}

function coerceNumber(value: unknown): number | undefined {
  const n =
    typeof value === 'string'
      ? Number(value)
      : typeof value === 'number'
        ? value
        : NaN
  return Number.isFinite(n) ? n : undefined
}

function coerceString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

export const Route = createFileRoute('/order/bulk-confirmed')({
  component: BulkConfirmedScreen,
  validateSearch: (search: Record<string, unknown>): BulkConfirmedSearch => ({
    order_ref: coerceString(search.order_ref),
    order_count: coerceNumber(search.order_count),
    order_total: coerceNumber(search.order_total),
    order_saved: coerceNumber(search.order_saved),
    order_discount_count: coerceNumber(search.order_discount_count),
    enquiry_count: coerceNumber(search.enquiry_count),
    enquiry_id: coerceString(search.enquiry_id),
  }),
})

/** "6,250" — grouped rupees, no decimals for whole amounts, else two places. */
function rupees(value: number): string {
  return value.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  })
}

function BulkConfirmedScreen() {
  return (
    <RequireBuyer>
      <BulkConfirmedView />
    </RequireBuyer>
  )
}

function BulkConfirmedView() {
  const navigate = useNavigate()
  const {
    order_ref,
    order_count,
    order_total,
    order_saved,
    order_discount_count,
    enquiry_count,
    enquiry_id,
  } = Route.useSearch()

  // Discounts were applied when at least one ordered line was discounted; the
  // grand total already reflects them, and we can surface the total saved.
  const hasDiscount =
    order_discount_count !== undefined &&
    order_discount_count > 0 &&
    order_saved !== undefined &&
    order_saved > 0

  const viewOrders = () => void navigate({ to: '/enquiries' })
  const backToCatalogue = () => void navigate({ to: '/catalogue', search: {} })

  const hasOrder = order_ref !== undefined
  const hasEnquiry = enquiry_id !== undefined

  const lede = hasOrder && hasEnquiry
    ? 'Your priced items are on order and the rest are with the desk to quote.'
    : hasOrder
      ? 'Thank you — your order has been recorded.'
      : hasEnquiry
        ? 'Your enquiry is with Fine Thread Overseas.'
        : 'Your request has been recorded.'

  return (
    <div className="min-h-screen bg-paper">
      <div className="mx-auto flex min-h-screen max-w-md flex-col px-6 py-14">
        {/* CONFIRMATION — quiet, considered */}
        <header className="space-y-3">
          <div className="font-mono text-[11px] uppercase tracking-[0.25em] text-thread">
            Bulk request
          </div>
          <h1 className="font-fraunces text-3xl font-normal leading-tight tracking-tight text-ink">
            All set
          </h1>
          <p className="font-grotesk text-sm text-ink-soft">{lede}</p>
        </header>

        {/* ORDERED — priced items placed as a direct order */}
        {hasOrder ? (
          <section className="mt-10 space-y-4 border-t border-selvedge pt-8">
            <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              Ordered
            </h2>
            <div className="inline-flex items-center gap-2 rounded-lg border border-selvedge bg-cloth px-4 py-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-thread">
                Ref
              </span>
              <span className="font-mono text-sm font-bold tracking-wide text-ink">
                {order_ref}
              </span>
            </div>
            <dl className="space-y-2.5 border-t border-selvedge pt-4">
              <div className="flex items-baseline justify-between gap-4">
                <dt className="font-grotesk text-sm text-ink-soft">
                  Items ordered
                </dt>
                <dd className="font-mono text-sm text-ink">
                  {order_count ?? 0}
                </dd>
              </div>
              {order_total !== undefined ? (
                <div className="flex items-baseline justify-between gap-4 border-t border-selvedge pt-3">
                  <dt className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
                    Grand total
                  </dt>
                  <dd className="font-mono text-lg font-bold text-ink">
                    Rs. {rupees(order_total)}
                  </dd>
                </div>
              ) : null}
            </dl>

            {/* Discounts — the total already reflects them; note the saving so
                the buyer sees their party discount was applied. The full
                per-line breakdown is on the proforma invoice. */}
            {hasDiscount ? (
              <div className="flex items-baseline justify-between gap-4 rounded-lg border border-orange/30 bg-orange/5 px-3 py-2">
                <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-orange">
                  You saved
                  {order_discount_count! > 0
                    ? ` · ${order_discount_count} ${
                        order_discount_count === 1 ? 'item' : 'items'
                      }`
                    : ''}
                </span>
                <span className="font-mono text-sm font-bold text-orange">
                  Rs. {rupees(order_saved!)}
                </span>
              </div>
            ) : null}
          </section>
        ) : null}

        {/* ADDED TO ENQUIRY — unpriced items sent to the desk to quote */}
        {hasEnquiry ? (
          <section className="mt-10 space-y-4 border-t border-selvedge pt-8">
            <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              Added to enquiry
            </h2>
            <dl className="space-y-2.5">
              <div className="flex items-baseline justify-between gap-4">
                <dt className="font-grotesk text-sm text-ink-soft">
                  Items to quote
                </dt>
                <dd className="font-mono text-sm text-ink">
                  {enquiry_count ?? 0}
                </dd>
              </div>
            </dl>
            <p className="font-mono text-[11px] leading-relaxed tracking-wide text-thread">
              The Brixon desk will quote these and reply in your enquiries.
            </p>
          </section>
        ) : null}

        {!hasOrder && !hasEnquiry ? (
          <section className="mt-10 border-t border-selvedge pt-8">
            <p className="font-grotesk text-sm text-ink-soft">
              You can follow this in your orders.
            </p>
          </section>
        ) : null}

        {/* ACTIONS */}
        <div className="mt-auto space-y-4 pt-12">
          {/* Proforma is the primary action when there's an order to invoice. */}
          {order_ref ? (
            <ProformaDownloadButton orderRef={order_ref} variant="primary" />
          ) : null}
          <div className="[&>button]:w-full">
            {order_ref ? (
              <GhostButton onClick={viewOrders}>View your orders</GhostButton>
            ) : (
              <PrimaryButton onClick={viewOrders}>View your orders</PrimaryButton>
            )}
          </div>
          <button
            type="button"
            onClick={backToCatalogue}
            className="w-full text-center font-mono text-xs uppercase tracking-[0.2em] text-indigo hover:underline"
          >
            Back to catalogue
          </button>
        </div>
      </div>
    </div>
  )
}
