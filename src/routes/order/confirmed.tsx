import { useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { ChevronLeft, FileDown } from 'lucide-react'
import PrimaryButton from '../../components/PrimaryButton'
import GhostButton from '../../components/GhostButton'
import RequireBuyer from '../../lib/require-buyer'
import { fetchAndDownloadProforma } from '../../lib/proforma-pdf'

interface OrderReceipt {
  order_ref: string
  article_no: string
  item_name: string
  metres: number
  base_rate?: number
  discount_pct?: number
  rate: number
  line_total: number
}

/**
 * The receipt arrives via search params — we navigate here straight after the
 * place_direct_order RPC returns, carrying its values. Numbers can arrive as
 * strings through the URL, so coerce; a blank order_ref marks a fallback.
 */
type ConfirmedSearch = OrderReceipt

function coerceNumber(value: unknown): number {
  const n = typeof value === 'string' ? Number(value) : (value as number)
  return Number.isFinite(n) ? n : 0
}

/** Optional numbers (base_rate, discount_pct) may simply be absent from the URL. */
function coerceOptionalNumber(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined
  const n = typeof value === 'string' ? Number(value) : (value as number)
  return Number.isFinite(n) ? n : undefined
}

function coerceString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export const Route = createFileRoute('/order/confirmed')({
  component: OrderConfirmedScreen,
  validateSearch: (search: Record<string, unknown>): ConfirmedSearch => ({
    order_ref: coerceString(search.order_ref),
    article_no: coerceString(search.article_no),
    item_name: coerceString(search.item_name),
    metres: coerceNumber(search.metres),
    base_rate: coerceOptionalNumber(search.base_rate),
    discount_pct: coerceOptionalNumber(search.discount_pct),
    rate: coerceNumber(search.rate),
    line_total: coerceNumber(search.line_total),
  }),
})

/** "6,250" — grouped rupees, no decimals for whole amounts, else two places. */
function rupees(value: number): string {
  const whole = Number.isInteger(value)
  return value.toLocaleString('en-IN', {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  })
}

/** "25" / "25.5" — metres printed without a forced decimal place. */
function metresLabel(value: number): string {
  return String(value)
}

/** "20" / "12.5" — a discount percent, tidy with no trailing zeros. */
function pctLabel(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1)
}

function OrderConfirmedScreen() {
  return (
    <RequireBuyer>
      <OrderConfirmedView />
    </RequireBuyer>
  )
}

function OrderConfirmedView() {
  const navigate = useNavigate()
  const receipt = Route.useSearch()

  const viewOrders = () => void navigate({ to: '/enquiries' })
  const backToCatalogue = () => void navigate({ to: '/catalogue', search: {} })

  // Proforma download — in-flight + error state for the utility action.
  const [downloading, setDownloading] = useState(false)
  const [downloadError, setDownloadError] = useState(false)

  const downloadProforma = async () => {
    if (downloading) return
    setDownloading(true)
    setDownloadError(false)
    try {
      await fetchAndDownloadProforma(receipt.order_ref)
    } catch {
      setDownloadError(true)
    } finally {
      setDownloading(false)
    }
  }

  // Defensive: if the essentials never made it into the URL, show a calm
  // fallback rather than a broken receipt.
  const hasReceipt = receipt.order_ref !== '' && receipt.line_total > 0

  // A party discount applied when there's a positive percent and a list rate
  // above the rate actually charged. When so, we surface the saving.
  const hasDiscount =
    receipt.discount_pct != null &&
    receipt.discount_pct > 0 &&
    receipt.base_rate != null &&
    receipt.base_rate > receipt.rate
  const saved = hasDiscount
    ? (receipt.base_rate! - receipt.rate) * receipt.metres
    : 0

  if (!hasReceipt) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-paper px-6 text-center">
        <div className="space-y-3">
          <div className="font-mono text-[11px] uppercase tracking-[0.25em] text-thread">
            Order
          </div>
          <h1 className="font-fraunces text-3xl font-normal tracking-tight text-ink">
            Order placed
          </h1>
          <p className="mx-auto max-w-xs font-grotesk text-sm text-ink-soft">
            Your order is with Fine Thread Overseas. You can follow it in your
            orders.
          </p>
        </div>
        <div className="flex w-full max-w-xs flex-col items-center gap-4 pt-2">
          <div className="w-full [&>button]:w-full">
            <PrimaryButton onClick={viewOrders}>View your orders</PrimaryButton>
          </div>
          <button
            type="button"
            onClick={backToCatalogue}
            className="font-mono text-xs uppercase tracking-[0.2em] text-indigo hover:underline"
          >
            Back to catalogue
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-paper">
      <div className="mx-auto flex min-h-screen max-w-md flex-col px-6 py-14">
        {/* CONFIRMATION — quiet, not a loud success banner */}
        <header className="space-y-3">
          <div className="font-mono text-[11px] uppercase tracking-[0.25em] text-thread">
            Order placed
          </div>
          <h1 className="font-fraunces text-3xl font-normal leading-tight tracking-tight text-ink">
            Order placed
          </h1>
          <p className="font-grotesk text-sm text-ink-soft">
            Thank you — your order has been recorded.
          </p>
          <div className="inline-flex items-center gap-2 rounded-lg border border-selvedge bg-cloth px-4 py-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-thread">
              Ref
            </span>
            <span className="font-mono text-sm font-bold tracking-wide text-ink">
              {receipt.order_ref}
            </span>
          </div>
        </header>

        {/* RECEIPT */}
        <section className="mt-10 space-y-5 border-t border-selvedge pt-8">
          <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
            Receipt
          </h2>

          {/* Article */}
          <div className="space-y-1">
            <div className="font-fraunces text-xl font-normal tracking-tight text-ink">
              {receipt.item_name}
            </div>
            <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              Art {receipt.article_no}
            </div>
          </div>

          {/* Calculation — metres × rate = total, precise and legible. When a
              party discount applied, the list rate, the discount and the final
              rate are all shown so the buyer sees exactly what they saved. */}
          <div className="space-y-3 border-t border-selvedge pt-5">
            <dl className="space-y-2.5">
              <div className="flex items-baseline justify-between gap-4">
                <dt className="font-grotesk text-sm text-ink-soft">Quantity</dt>
                <dd className="font-mono text-sm text-ink">
                  {metresLabel(receipt.metres)} m
                </dd>
              </div>

              {hasDiscount ? (
                <>
                  <div className="flex items-baseline justify-between gap-4">
                    <dt className="font-grotesk text-sm text-ink-soft">
                      List rate
                    </dt>
                    <dd className="font-mono text-sm text-thread line-through">
                      Rs. {rupees(receipt.base_rate!)}
                      <span> / mtr</span>
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-4">
                    <dt className="font-grotesk text-sm text-ink-soft">
                      Discount
                    </dt>
                    <dd className="font-mono text-sm font-semibold text-orange">
                      {pctLabel(receipt.discount_pct!)}% off
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-4">
                    <dt className="font-grotesk text-sm text-ink-soft">
                      Your rate
                    </dt>
                    <dd className="font-mono text-sm text-ink">
                      Rs. {rupees(receipt.rate)}
                      <span className="text-thread"> / mtr</span>
                    </dd>
                  </div>
                </>
              ) : (
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="font-grotesk text-sm text-ink-soft">Rate</dt>
                  <dd className="font-mono text-sm text-ink">
                    Rs. {rupees(receipt.rate)}
                    <span className="text-thread"> / mtr</span>
                  </dd>
                </div>
              )}
            </dl>

            <div className="flex items-baseline justify-between gap-4 border-t border-selvedge pt-3">
              <dt className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
                {metresLabel(receipt.metres)} m × Rs. {rupees(receipt.rate)}
              </dt>
              <dd className="font-mono text-lg font-bold text-ink">
                Rs. {rupees(receipt.line_total)}
              </dd>
            </div>

            {hasDiscount ? (
              <div className="flex items-baseline justify-between gap-4 rounded-lg border border-orange/30 bg-orange/5 px-3 py-2">
                <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-orange">
                  You saved
                </span>
                <span className="font-mono text-sm font-bold text-orange">
                  Rs. {rupees(saved)}
                </span>
              </div>
            ) : null}
          </div>
        </section>

        {/* Quiet processing note */}
        <p className="mt-8 font-mono text-[11px] leading-relaxed tracking-wide text-thread">
          Fine Thread Overseas will process this order and follow up on the
          details.
        </p>

        {/* ACTIONS — structured so a proforma-invoice button can slot in later */}
        <div className="mt-auto space-y-4 pt-12">
          {/* Proforma invoice — primary action, uses this order_ref. */}
          {receipt.order_ref !== '' && (
            <div className="space-y-2">
              <div className="[&>button]:w-full">
                <PrimaryButton
                  onClick={() => void downloadProforma()}
                  disabled={downloading}
                  icon={<FileDown size={16} />}
                >
                  {downloading
                    ? 'Preparing invoice…'
                    : 'Download proforma invoice'}
                </PrimaryButton>
              </div>
              {downloadError && (
                <p className="font-grotesk text-xs text-thread">
                  Couldn't generate the invoice. Please try again.
                </p>
              )}
            </div>
          )}

          <div className="[&>button]:w-full">
            <GhostButton onClick={viewOrders}>View your orders</GhostButton>
          </div>

          <div className="[&>button]:w-full">
            <GhostButton onClick={backToCatalogue} icon={<ChevronLeft size={16} />}>
              Back to catalogue
            </GhostButton>
          </div>
        </div>
      </div>
    </div>
  )
}
