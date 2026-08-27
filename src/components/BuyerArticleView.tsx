import { useState, type ReactNode } from 'react'
import Swatch from './Swatch'
import StockStrip from './StockStrip'
import type { StockStatus } from './StatusPill'

/**
 * The buyer-shaped article payload (from brixon_get_article's buyer branch and
 * the admin-only brixon_get_article_as_buyer preview): sizes only, no lot
 * labels, no per-metre price, visibility-filtered specs.
 */
export interface BuyerArticleSpec {
  label: string
  value: string
}

export interface BuyerArticle {
  article_no: string
  name: string
  shade: string | null
  image_url: string | null
  total_metres: number
  lot_count: number
  stock_status: string
  lots: number[]
  specs: BuyerArticleSpec[]
  wholesale_price: number | null
  price_on_request: boolean
}

/**
 * The RPC already speaks the pill's vocabulary; older 'low'/'out' values are
 * mapped to their successors, and anything unknown falls back to sold out.
 */
export function toStockStatus(value: string): StockStatus {
  if (value === 'in_stock') return 'in_stock'
  if (value === 'held' || value === 'low') return 'held'
  return 'sold_out'
}

/** "6,250" — grouped rupees; whole amounts drop the decimals. */
export function rupees(value: number): string {
  return value.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  })
}

// The Bolt's status line borrows the stock vocabulary and colours it in place.
const BOLT_STATUS: Record<StockStatus, { label: string; color: string }> = {
  in_stock: { label: 'In Stock', color: 'text-avail' },
  held: { label: 'Held', color: 'text-low' },
  sold_out: { label: 'Sold Out', color: 'text-out' },
}

/**
 * Presentational buyer view of an article — hero, title, price rule, the Bolt,
 * and the specification list. Deliberately holds NO order / enquiry / save /
 * cart / navigation logic, so it can back both the buyer route and the admin
 * "See buyer view" QA preview.
 *
 * `heroAction` is an optional overlay (e.g. the buyer's Save control) pinned to
 * the hero's bottom-right; the admin preview omits it for a read-only view.
 */
export default function BuyerArticleView({
  article,
  heroAction,
}: {
  article: BuyerArticle
  heroAction?: ReactNode
}) {
  const [imageFailed, setImageFailed] = useState(false)

  // Show the real FTO photo when the RPC hands back a usable URL; fall back to
  // the woven Swatch when it's absent or the image fails to load.
  const imageUrl = article.image_url?.trim() ?? ''
  const showImage = imageUrl !== '' && !imageFailed

  const boltStatus = BOLT_STATUS[toStockStatus(article.stock_status)]

  // The item name is frequently a placeholder ("NA"/"N/A") with no buyer value;
  // only surface it as a spec row when it carries a real label.
  const trimmedName = article.name?.trim() ?? ''
  const upperName = trimmedName.toUpperCase()
  const hasName =
    trimmedName !== '' && upperName !== 'NA' && upperName !== 'N/A'

  return (
    <div className="space-y-8">
      {/* HERO */}
      <section className="relative">
        {showImage ? (
          <img
            src={imageUrl}
            alt={article.name}
            className="h-80 w-full rounded-xl border border-selvedge object-cover"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <Swatch seed={article.shade ?? article.article_no} size="hero" />
        )}

        {/* Mill badge — blurred dark chip, bottom-left */}
        <div className="absolute bottom-3 left-3 rounded-md bg-ink/70 px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.2em] text-cloth backdrop-blur-sm">
          Brixon · {article.article_no}
        </div>

        {/* Optional overlay control — bottom-right, opposite the badge */}
        {heroAction ? (
          <div className="absolute bottom-3 right-3">{heroAction}</div>
        ) : null}
      </section>

      {/* TITLE — article number only; the item name lives in Specification */}
      <section className="space-y-2">
        <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
          Article
        </div>
        <h1 className="font-fraunces text-3xl font-normal leading-tight tracking-tight text-ink">
          {article.article_no}
        </h1>

        {/* PRICE — buyers see wholesale or a request line; never per-metre */}
        {article.price_on_request || article.wholesale_price == null ? (
          <p className="font-grotesk text-sm">
            <span className="italic text-ink-soft">Price on request</span>
            <span className="text-thread"> · add to an enquiry for a quote</span>
          </p>
        ) : (
          <p className="font-mono text-lg text-ink">
            Rs. {article.wholesale_price}
            <span className="text-sm text-thread"> / mtr</span>
          </p>
        )}
      </section>

      {/* THE BOLT — the signature element */}
      <section className="space-y-3 border-t border-selvedge pt-8">
        <div className="flex items-baseline justify-between">
          <span
            className={`font-mono text-xs uppercase tracking-[0.2em] ${boltStatus.color}`}
          >
            ● {boltStatus.label}
          </span>
          <span className="font-mono text-xs text-ink-soft">
            <span className="font-semibold text-ink">
              {article.total_metres.toFixed(1)} m
            </span>
            {' · '}
            {article.lot_count} {article.lot_count === 1 ? 'lot' : 'lots'}
          </span>
        </div>

        <StockStrip totalMetres={article.total_metres} sizes={article.lots} />
      </section>

      {/* SPECIFICATION — mill ticket */}
      {hasName || article.specs.length > 0 ? (
        <section className="space-y-4 border-t border-selvedge pt-8">
          <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
            Specification
          </h2>
          <dl className="border-t border-selvedge">
            {/* Item name — leads the ticket, but only when it's a real label */}
            {hasName ? (
              <div className="flex items-baseline justify-between gap-4 border-b border-selvedge py-3">
                <dt className="font-grotesk text-sm text-ink-soft">Item</dt>
                <dd className="text-right font-mono text-sm uppercase tracking-wide text-ink">
                  {trimmedName}
                </dd>
              </div>
            ) : null}
            {article.specs.map((spec) => (
              <div
                key={spec.label}
                className="flex items-baseline justify-between gap-4 border-b border-selvedge py-3"
              >
                <dt className="font-grotesk text-sm text-ink-soft">
                  {spec.label}
                </dt>
                <dd className="text-right font-mono text-sm uppercase tracking-wide text-ink">
                  {spec.value}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
    </div>
  )
}
