import { useEffect, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Bell, Heart } from 'lucide-react'
import BuyerShell from '../components/BuyerShell'
import ArticleRow from '../components/ArticleRow'
import IconButton from '../components/IconButton'
import Toggle from '../components/Toggle'
import type { StockStatus } from '../components/StatusPill'
import RequireBuyer from '../lib/require-buyer'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'

export const Route = createFileRoute('/saved')({ component: SavedScreen })

/** Sizes-only summary from the firewalled RPC — no prices, no lot labels. */
interface SavedArticle {
  article_no: string
  name: string
  total_metres: number
  stock_status: string
  image_url: string | null
}

function toStockStatus(value: string): StockStatus {
  if (value === 'in_stock') return 'in_stock'
  if (value === 'held' || value === 'low') return 'held'
  return 'sold_out'
}

function SavedScreen() {
  return (
    <RequireBuyer>
      <SavedView />
    </RequireBuyer>
  )
}

function SavedView() {
  const navigate = useNavigate()
  const { identity } = useAuth()
  const buyerId = identity?.kind === 'buyer' ? identity.buyerId : null

  const [articles, setArticles] = useState<SavedArticle[]>([])
  const [notifyOn, setNotifyOn] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!buyerId) return
    let active = true
    setLoading(true)
    setError(null)

    const load = async () => {
      // Which articles the buyer bookmarked / subscribed to — both RLS-scoped.
      const [savesRes, notifyRes] = await Promise.all([
        supabase
          .from('brixon_buyer_saves')
          .select('article_no')
          .eq('buyer_id', buyerId),
        supabase
          .from('brixon_notify_subscriptions')
          .select('article_no')
          .eq('buyer_id', buyerId),
      ])

      if (!active) return
      if (savesRes.error) {
        setError("Couldn't load your saved articles. Please try again.")
        setLoading(false)
        return
      }

      const articleNos = (savesRes.data ?? []).map(
        (row) => row.article_no as string,
      )
      setNotifyOn(
        new Set(
          (notifyRes.data ?? []).map((row) => row.article_no as string),
        ),
      )

      // Display data comes only through the firewalled RPC, one per article.
      const results = await Promise.all(
        articleNos.map((articleNo) =>
          supabase
            .rpc('brixon_get_article', { p_article_no: articleNo })
            .then(({ data }) => (data ?? null) as SavedArticle | null),
        ),
      )

      if (!active) return
      setArticles(results.filter((a): a is SavedArticle => a !== null))
      setLoading(false)
    }

    void load()
    return () => {
      active = false
    }
  }, [buyerId])

  const openArticle = (articleNo: string) =>
    void navigate({ to: '/article/$id', params: { id: articleNo } })

  const unsave = (articleNo: string) => {
    // Optimistic: drop it from the list, then tell the server.
    setArticles((prev) => prev.filter((a) => a.article_no !== articleNo))
    setNotifyOn((prev) => {
      const next = new Set(prev)
      next.delete(articleNo)
      return next
    })
    void supabase.rpc('unsave_article', { p_article_no: articleNo })
  }

  const toggleNotify = (articleNo: string, next: boolean) => {
    setNotifyOn((prev) => {
      const updated = new Set(prev)
      if (next) updated.add(articleNo)
      else updated.delete(articleNo)
      return updated
    })
    void supabase.rpc(
      next ? 'subscribe_to_notify' : 'unsubscribe_from_notify',
      { p_article_no: articleNo },
    )
  }

  const outOfStock = articles.filter(
    (a) => a.stock_status === 'sold_out' || a.stock_status === 'out',
  )

  return (
    <BuyerShell eyebrow="BOOKMARKED" title="Saved" activeTab="saved">
      <div className="space-y-8">
        {loading ? (
            <SavedSkeleton rows={4} />
          ) : error ? (
            <div className="py-16 text-center">
              <p className="font-grotesk text-sm text-out">{error}</p>
            </div>
          ) : articles.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-16 text-center">
              <p className="font-fraunces text-xl text-ink">Nothing saved yet</p>
              <p className="max-w-xs font-grotesk text-sm text-ink-soft">
                Articles you save will appear here, ready to enquire when you
                are.
              </p>
              <button
                type="button"
                onClick={() => void navigate({ to: '/catalogue', search: {} })}
                className="mt-1 font-mono text-xs uppercase tracking-widest text-indigo hover:underline"
              >
                Browse the catalogue
              </button>
            </div>
          ) : (
            <>
              {/* SAVED LEDGER — a continuous hairline-divided list */}
              <section className="space-y-4">
                <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
                  {articles.length}{' '}
                  {articles.length === 1 ? 'article' : 'articles'} · saved
                </h2>
                <div className="border-t border-selvedge [&>div:last-child]:border-b-0 [&>div:last-child>div:first-child>button]:border-b-0">
                  {articles.map((article) => (
                    <div
                      key={article.article_no}
                      className="flex items-center gap-1 border-b border-selvedge"
                    >
                      <div className="min-w-0 flex-1">
                        <ArticleRow
                          articleNo={article.article_no}
                          name={article.name}
                          totalMetres={article.total_metres}
                          status={toStockStatus(article.stock_status)}
                          swatchSeed={article.article_no}
                          imageUrl={article.image_url}
                          onClick={() => openArticle(article.article_no)}
                        />
                      </div>
                      <IconButton
                        icon={<Heart size={18} fill="currentColor" />}
                        ariaLabel={`Remove ${article.article_no} from saved`}
                        variant="outline"
                        onClick={() => unsave(article.article_no)}
                      />
                    </div>
                  ))}
                </div>
              </section>

              {/* BACK-IN-STOCK ALERTS */}
              {outOfStock.length > 0 ? (
                <section className="space-y-3">
                  <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
                    Back-in-stock alerts
                  </h2>
                  <div className="space-y-2">
                    {outOfStock.map((article) => {
                      const on = notifyOn.has(article.article_no)
                      return (
                        <div
                          key={article.article_no}
                          className="flex items-center gap-3 rounded-xl border border-selvedge bg-cloth p-4"
                        >
                          <Bell size={18} className="flex-shrink-0 text-thread" />
                          <div className="min-w-0 flex-1">
                            <div className="font-mono text-sm font-bold text-ink">
                              {article.article_no}
                            </div>
                            <div className="font-grotesk text-xs text-thread">
                              {on
                                ? "We'll ping you when it's back."
                                : 'Out of stock — get notified when it returns.'}
                            </div>
                          </div>
                          <Toggle
                            on={on}
                            onChange={(next) =>
                              toggleNotify(article.article_no, next)
                            }
                            ariaLabel={`Notify when ${article.article_no} is back in stock`}
                          />
                        </div>
                      )
                    })}
                  </div>
                </section>
              ) : null}
            </>
          )}
      </div>
    </BuyerShell>
  )
}

/**
 * Loading placeholder that mirrors the saved row silhouette (thumb + two lines +
 * trailing action) so the ledger holds its shape while saves resolve.
 */
function SavedSkeleton({ rows }: { rows: number }) {
  return (
    <section className="space-y-4">
      <div className="h-3 w-28 animate-pulse rounded bg-selvedge/50" />
      <div className="border-t border-selvedge [&>div:last-child]:border-b-0">
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            className="flex w-full items-center gap-3 border-b border-selvedge px-2 py-3"
          >
            <div className="h-16 w-16 flex-shrink-0 animate-pulse rounded-lg bg-selvedge/60" />
            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="h-4 w-2/3 animate-pulse rounded bg-selvedge/60" />
              <div className="h-3 w-1/3 animate-pulse rounded bg-selvedge/40" />
            </div>
            <div className="h-9 w-9 flex-shrink-0 animate-pulse rounded-lg bg-selvedge/40" />
          </div>
        ))}
      </div>
    </section>
  )
}
