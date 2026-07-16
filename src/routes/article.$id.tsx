import { useEffect, useRef, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Check, ChevronLeft, Heart, ShoppingBag } from 'lucide-react'
import Swatch from '../components/Swatch'
import StockStrip from '../components/StockStrip'
import StepperInput from '../components/StepperInput'
import PrimaryButton from '../components/PrimaryButton'
import IconButton from '../components/IconButton'
import type { StockStatus } from '../components/StatusPill'
import RequireBuyer from '../lib/require-buyer'
import { supabase } from '../lib/supabase'
import { pushRecentlyViewed } from '../lib/recently-viewed'
import { useEnquiryCart } from '../lib/enquiry-cart'

export const Route = createFileRoute('/article/$id')({
  component: ArticleScreen,
})

/**
 * Shape of the firewalled RPC for a buyer: sizes only, no lot labels, no prices.
 * `lots` is a plain number[] of metre sizes; `specs` is already in sort order.
 */
interface ArticleSpec {
  label: string
  value: string
}

interface ArticleDetail {
  article_no: string
  name: string
  shade: string | null
  image_url: string | null
  total_metres: number
  lot_count: number
  stock_status: string
  lots: number[]
  specs: ArticleSpec[]
  wholesale_price: number | null
  price_on_request: boolean
}

/** The RPC already speaks the pill's vocabulary; fall back to out-of-stock. */
function toStockStatus(value: string): StockStatus {
  return value === 'in_stock' || value === 'low' ? value : 'out'
}

type ScreenState =
  | { phase: 'loading' }
  | { phase: 'error'; message: string }
  | { phase: 'notFound' }
  | { phase: 'ready'; article: ArticleDetail }

function ArticleScreen() {
  const { id } = Route.useParams()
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
        void pushRecentlyViewed({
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
  }, [id])

  return (
    <RequireBuyer>
      <ArticleBody state={state} />
    </RequireBuyer>
  )
}

function ArticleBody({ state }: { state: ScreenState }) {
  const navigate = useNavigate()
  const goHome = () => void navigate({ to: '/', search: {} })

  if (state.phase === 'loading') {
    return (
      <CenteredShell>
        <span className="font-mono text-xs uppercase tracking-widest text-thread">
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

  const [saved, setSaved] = useState(false)
  const [qty, setQty] = useState(5.0)
  const [added, setAdded] = useState(false)
  const [imageFailed, setImageFailed] = useState(false)
  const addedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Show the real FTO photo when the RPC hands back a usable URL; fall back to
  // the woven Swatch when it's absent or the image fails to load.
  const imageUrl = article.image_url?.trim() ?? ''
  const showImage = imageUrl !== '' && !imageFailed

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
    addItem(article.article_no, article.name, qty)
    setAdded(true)
    if (addedTimer.current) clearTimeout(addedTimer.current)
    addedTimer.current = setTimeout(() => setAdded(false), 1600)
  }

  return (
    <div className="min-h-screen bg-paper">
      <div className="mx-auto flex min-h-screen max-w-md flex-col">
        <main className="flex-1 space-y-6 overflow-y-auto px-5 pb-28 pt-4">
          {/* HERO */}
          <section className="relative">
            {showImage ? (
              <img
                src={imageUrl}
                alt={article.name}
                className="h-56 w-full rounded-xl border border-selvedge object-cover"
                onError={() => setImageFailed(true)}
              />
            ) : (
              <Swatch seed={article.shade ?? article.article_no} size="hero" />
            )}

            <div className="absolute left-3 top-3 rounded-md border border-selvedge bg-cloth px-2 py-1 font-mono text-[11px] uppercase tracking-widest text-ink">
              Brixon · {article.article_no}
            </div>

            <div className="absolute right-3 top-3">
              <IconButton
                icon={
                  <Heart
                    size={18}
                    fill={saved ? 'currentColor' : 'none'}
                    className={saved ? 'text-indigo' : undefined}
                  />
                }
                ariaLabel={saved ? 'Remove from saved' : 'Save article'}
                variant="outline"
                onClick={() => void toggleSave()}
              />
            </div>
          </section>

          {/* TITLE */}
          <section className="space-y-1">
            <div className="font-mono text-[11px] uppercase tracking-widest text-thread">
              Art {article.article_no}
            </div>
            <h1 className="font-fraunces text-3xl leading-tight text-ink">
              {article.name}
            </h1>

            {/* PRICE */}
            {article.price_on_request || article.wholesale_price == null ? (
              <p className="font-grotesk text-sm text-ink-soft">
                Price on request
                <span className="text-thread"> · add to an enquiry for a quote</span>
              </p>
            ) : (
              <p className="font-mono text-lg text-ink">
                Rs. {article.wholesale_price}
                <span className="text-sm text-ink-soft"> / mtr</span>
              </p>
            )}
          </section>

          {/* THE BOLT */}
          <StockStrip totalMetres={article.total_metres} sizes={article.lots} />

          {/* SPEC TABLE */}
          {article.specs.length > 0 ? (
            <section className="overflow-hidden rounded-xl border border-selvedge bg-cloth">
              {article.specs.map((spec, i) => (
                <div
                  key={spec.label}
                  className={`flex items-baseline justify-between gap-4 px-4 py-3 ${
                    i > 0 ? 'border-t border-selvedge' : ''
                  }`}
                >
                  <span className="font-grotesk text-sm text-ink-soft">
                    {spec.label}
                  </span>
                  <span className="text-right font-mono text-sm text-ink">
                    {spec.value}
                  </span>
                </div>
              ))}
            </section>
          ) : null}
        </main>

        {/* BOTTOM ACTION BAR */}
        <div className="sticky bottom-0 flex items-center gap-3 border-t border-selvedge bg-paper px-5 py-3">
          <StepperInput value={qty} onChange={setQty} step={0.5} min={0.5} />
          <div className="flex-1 [&>button]:w-full">
            <PrimaryButton
              onClick={addToEnquiry}
              icon={added ? <Check size={16} /> : <ShoppingBag size={16} />}
            >
              {added ? 'Added' : 'Add to enquiry'}
            </PrimaryButton>
          </div>
        </div>
      </div>

      {/* Floating controls, over the hero */}
      <div className="pointer-events-none fixed inset-x-0 top-0">
        <div className="mx-auto flex max-w-md items-center justify-between p-4">
          <div className="pointer-events-auto">
            <IconButton
              icon={<ChevronLeft size={20} />}
              ariaLabel="Back to catalogue"
              variant="outline"
              onClick={onBack}
            />
          </div>
          <div className="pointer-events-auto relative">
            <IconButton
              icon={<ShoppingBag size={20} />}
              ariaLabel={`Open enquiry cart (${articleCount})`}
              variant="outline"
              onClick={() => void navigate({ to: '/enquiry' })}
            />
            {articleCount > 0 ? (
              <span className="absolute -right-1 -top-1 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-indigo px-1 font-mono text-[11px] text-cloth">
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
