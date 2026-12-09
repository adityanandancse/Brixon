import { useEffect, useRef, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Check, ChevronLeft, Heart, ShoppingBag } from 'lucide-react'
import PrimaryButton from '../components/PrimaryButton'
import IconButton from '../components/IconButton'
import BuyerArticleView, {
  toStockStatus,
  rupees,
  type BuyerArticle,
} from '../components/BuyerArticleView'
import RequireBuyer from '../lib/require-buyer'
import { supabase } from '../lib/supabase'
import { pushRecentlyViewed } from '../lib/recently-viewed'
import { useAuth } from '../lib/auth'
import { useEnquiryCart } from '../lib/enquiry-cart'
import { useBuyerAccess, canOrder, ORDER_BLOCKED_NOTE } from '../lib/buyer-access'
import { ARTICLE_UNAVAILABLE_MESSAGE, isArticleHiddenError } from '../lib/order-errors'

export const Route = createFileRoute('/article/$id')({
  component: ArticleScreen,
})

// The buyer-shaped RPC payload (sizes only, no lot labels, no per-metre price)
// is the presentational component's article shape — shared to avoid drift.
type ArticleDetail = BuyerArticle

type ScreenState =
  | { phase: 'loading' }
  | { phase: 'error'; message: string }
  | { phase: 'notFound' }
  | { phase: 'ready'; article: ArticleDetail }

function ArticleScreen() {
  const { id } = Route.useParams()
  const { identity } = useAuth()
  const buyerId = identity?.kind === 'buyer' ? identity.buyerId : null
  const [state, setState] = useState<ScreenState>({ phase: 'loading' })

  useEffect(() => {
    let active = true
    setState({ phase: 'loading' })

    supabase
      .rpc('brixon_get_article', { p_article_no: id })
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          setState({
            phase: 'error',
            message: "Couldn't load this article. Please try again.",
          })
          return
        }
        // Hidden or missing articles return null by design.
        const article = (data ?? null) as ArticleDetail | null
        if (!article) {
          setState({ phase: 'notFound' })
          return
        }
        setState({ phase: 'ready', article })
        void pushRecentlyViewed(buyerId, {
          articleNo: article.article_no,
          name: article.name,
          totalMetres: article.total_metres,
          status: toStockStatus(article.stock_status),
          imageUrl: article.image_url,
        })
      })

    return () => {
      active = false
    }
  }, [id, buyerId])

  return (
    <RequireBuyer>
      <ArticleBody state={state} />
    </RequireBuyer>
  )
}

function ArticleBody({ state }: { state: ScreenState }) {
  const navigate = useNavigate()
  const goHome = () => void navigate({ to: '/catalogue', search: {} })

  if (state.phase === 'loading') {
    return (
      <CenteredShell>
        <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
          Loading…
        </span>
      </CenteredShell>
    )
  }

  if (state.phase === 'error') {
    return (
      <CenteredShell>
        <p className="font-grotesk text-sm text-out">{state.message}</p>
        <BackLink onClick={goHome} />
      </CenteredShell>
    )
  }

  if (state.phase === 'notFound') {
    return (
      <CenteredShell>
        <h1 className="font-fraunces text-xl text-ink">Article unavailable</h1>
        <p className="font-grotesk text-sm text-ink-soft">
          This article isn't available.
        </p>
        <BackLink onClick={goHome} />
      </CenteredShell>
    )
  }

  return <ArticleDetailView article={state.article} onBack={goHome} />
}

function ArticleDetailView({
  article,
  onBack,
}: {
  article: ArticleDetail
  onBack: () => void
}) {
  const navigate = useNavigate()
  const { addItem, articleCount } = useEnquiryCart()

  // View-only / invited buyers can browse but not place direct orders; the
  // order bar is replaced with a calm note for them. Enquiries stay open.
  const { status: access } = useBuyerAccess()
  const allowOrder = canOrder(access)

  // A priced article gets the direct-order bar; everything else keeps the
  // enquiry flow. Reuse the exact fields the detail already exposes.
  const isPriced =
    article.wholesale_price != null && !article.price_on_request

  const [saved, setSaved] = useState(false)
  const [enquiryQty, setEnquiryQty] = useState('')
  const [added, setAdded] = useState(false)
  const addedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Direct-order state (priced articles only): open metres entry as raw text
  // so decimals type cleanly, plus in-flight / error for the RPC. Starts empty
  // (a greyed "0" placeholder hints the field) so there's no leading 0 to
  // backspace; empty parses to 0, keeping the order button disabled until a
  // positive quantity is typed.
  const [orderQty, setOrderQty] = useState('')
  const [placing, setPlacing] = useState(false)
  const [orderError, setOrderError] = useState<string | null>(null)

  const orderMetres = Number(orderQty)
  const orderValid = orderQty.trim() !== '' && Number.isFinite(orderMetres) && orderMetres > 0

  // Enquiry quantity mirrors the priced field: open decimal text, empty by
  // default, valid only once a positive number is typed.
  const enquiryMetres = Number(enquiryQty)
  const enquiryValid =
    enquiryQty.trim() !== '' && Number.isFinite(enquiryMetres) && enquiryMetres > 0
  const orderTotal =
    orderValid && article.wholesale_price != null
      ? orderMetres * article.wholesale_price
      : 0

  const placeOrder = async () => {
    if (!orderValid || placing) return
    setPlacing(true)
    setOrderError(null)
    const { data, error } = await supabase.rpc('place_direct_order', {
      p_article_no: article.article_no,
      p_metres: orderMetres,
    })
    if (error || !data) {
      setPlacing(false)
      setOrderError(
        isArticleHiddenError(error?.message)
          ? ARTICLE_UNAVAILABLE_MESSAGE
          : "Couldn't place your order. Please try again.",
      )
      return
    }
    const receipt = data as {
      order_ref: string
      article_no: string
      item_name: string
      metres: number
      base_rate: number | null
      discount_pct: number | null
      rate: number
      line_total: number
    }
    void navigate({
      to: '/order/confirmed',
      search: {
        order_ref: receipt.order_ref,
        article_no: receipt.article_no,
        item_name: receipt.item_name,
        metres: receipt.metres,
        base_rate: receipt.base_rate ?? undefined,
        discount_pct: receipt.discount_pct ?? undefined,
        rate: receipt.rate,
        line_total: receipt.line_total,
      },
    })
  }

  useEffect(() => {
    return () => {
      if (addedTimer.current) clearTimeout(addedTimer.current)
    }
  }, [])

  // Reflect whether this article is already bookmarked (RLS-scoped to buyer).
  useEffect(() => {
    let active = true
    supabase
      .from('brixon_buyer_saves')
      .select('article_no')
      .eq('article_no', article.article_no)
      .maybeSingle()
      .then(({ data }) => {
        if (active) setSaved(Boolean(data))
      })
    return () => {
      active = false
    }
  }, [article.article_no])

  const toggleSave = async () => {
    const next = !saved
    setSaved(next)
    const { error } = await supabase.rpc(
      next ? 'save_article' : 'unsave_article',
      {
        p_article_no: article.article_no,
      },
    )
    if (error) {
      setSaved(!next)
    }
  }

  const addToEnquiry = () => {
    if (!enquiryValid) return
    addItem(article.article_no, article.name, enquiryMetres)
    setAdded(true)
    if (addedTimer.current) clearTimeout(addedTimer.current)
    addedTimer.current = setTimeout(() => setAdded(false), 1600)
  }

  return (
    <div className="min-h-screen bg-paper">
      <div className="mx-auto flex min-h-screen max-w-md flex-col">
        <main className="flex-1 overflow-y-auto px-5 pb-28 pt-4">
          <BuyerArticleView
            article={article}
            heroAction={
              <div className="rounded-lg border border-selvedge bg-cloth/90 shadow-sm backdrop-blur-sm">
                <IconButton
                  icon={
                    <Heart
                      size={18}
                      fill={saved ? 'currentColor' : 'none'}
                      className={saved ? 'text-indigo' : undefined}
                    />
                  }
                  ariaLabel={saved ? 'Remove from saved' : 'Save article'}
                  variant="ghost"
                  onClick={() => void toggleSave()}
                />
              </div>
            }
          />
        </main>

        {/* BOTTOM ACTION BAR — priced articles order direct; others enquire */}
        {isPriced && !allowOrder ? (
          <div className="sticky bottom-0 space-y-1.5 border-t border-selvedge bg-paper px-5 py-4 text-center">
            <p className="font-grotesk text-sm text-ink-soft">
              {ORDER_BLOCKED_NOTE}
            </p>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-thread">
              Browsing stays open
            </p>
          </div>
        ) : isPriced ? (
          <div className="sticky bottom-0 space-y-3 border-t border-selvedge bg-paper px-5 py-4">
            {orderError ? (
              <p className="font-grotesk text-xs text-out">{orderError}</p>
            ) : null}

            <div className="flex items-center gap-3">
              {/* OPEN quantity + unit — free positive metres, decimals allowed */}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  inputMode="decimal"
                  value={orderQty}
                  onChange={(e) => setOrderQty(e.target.value)}
                  placeholder="0"
                  aria-label="Quantity to order"
                  className="h-12 w-24 rounded-lg border border-selvedge bg-cloth px-3 text-right font-mono text-lg text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-1 focus:ring-indigo"
                />
                {/* Unit — locked to Meter for now (placeholder for future units) */}
                <select
                  defaultValue="meter"
                  disabled
                  aria-label="Unit"
                  className="h-12 rounded-lg border border-selvedge bg-cloth px-3 font-mono text-sm text-ink-soft focus:border-indigo focus:outline-none focus:ring-1 focus:ring-indigo disabled:cursor-not-allowed disabled:opacity-70"
                >
                  <option value="meter">Meter</option>
                </select>
              </div>

              {/* LIVE order total */}
              <div className="flex-1 text-right">
                <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-thread">
                  Order total
                </div>
                <div className="font-mono text-lg font-bold text-ink">
                  Rs. {rupees(orderTotal)}
                </div>
              </div>
            </div>

            <div className="[&>button]:w-full">
              <PrimaryButton
                onClick={() => void placeOrder()}
                disabled={!orderValid || placing}
              >
                {placing ? 'Placing order…' : 'Place order'}
              </PrimaryButton>
            </div>

            <p className="text-center font-mono text-[10px] uppercase tracking-[0.2em] text-thread">
              Order goes to Fine Thread Overseas.
            </p>
          </div>
        ) : (
          <div className="sticky bottom-0 flex items-center gap-3 border-t border-selvedge bg-paper px-5 py-4">
            {/* OPEN quantity + unit — matches the priced-order field */}
            <div className="flex items-center gap-2">
              <input
                type="text"
                inputMode="decimal"
                value={enquiryQty}
                onChange={(e) => setEnquiryQty(e.target.value)}
                placeholder="0"
                aria-label="Quantity to add"
                className="h-12 w-24 rounded-lg border border-selvedge bg-cloth px-3 text-right font-mono text-lg text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-1 focus:ring-indigo"
              />
              {/* Unit — locked to Meter for now (placeholder for future units) */}
              <select
                defaultValue="meter"
                disabled
                aria-label="Unit"
                className="h-12 rounded-lg border border-selvedge bg-cloth px-3 font-mono text-sm text-ink-soft focus:border-indigo focus:outline-none focus:ring-1 focus:ring-indigo disabled:cursor-not-allowed disabled:opacity-70"
              >
                <option value="meter">Meter</option>
              </select>
            </div>
            <div className="flex-1 [&>button]:w-full">
              <PrimaryButton
                onClick={addToEnquiry}
                disabled={!enquiryValid}
                icon={added ? <Check size={16} /> : <ShoppingBag size={16} />}
              >
                {added ? 'Added' : 'Add to enquiry'}
              </PrimaryButton>
            </div>
          </div>
        )}
      </div>

      {/* Floating controls, over the hero */}
      <div className="pointer-events-none fixed inset-x-0 top-0">
        <div className="mx-auto flex max-w-md items-center justify-between p-4">
          <div className="pointer-events-auto rounded-lg border border-selvedge bg-cloth/90 shadow-sm backdrop-blur-sm">
            <IconButton
              icon={<ChevronLeft size={20} />}
              ariaLabel="Back to catalogue"
              variant="ghost"
              onClick={onBack}
            />
          </div>
          <div className="pointer-events-auto relative">
            <div className="rounded-lg border border-selvedge bg-cloth/90 shadow-sm backdrop-blur-sm">
              <IconButton
                icon={<ShoppingBag size={20} />}
                ariaLabel={`Open enquiry cart (${articleCount})`}
                variant="ghost"
                onClick={() => void navigate({ to: '/enquiry' })}
              />
            </div>
            {articleCount > 0 ? (
              <span className="absolute -right-1 -top-1 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-orange px-1 font-mono text-[11px] text-cloth">
                {articleCount}
              </span>
            ) : null}
          </div>
        </div>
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
      Back to catalogue
    </button>
  )
}
