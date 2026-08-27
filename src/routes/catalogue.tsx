import { useEffect, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import BuyerShell from '../components/BuyerShell'
import SearchScanInput from '../components/SearchScanInput'
import ArticleRow from '../components/ArticleRow'
import BulkMode from '../components/BulkMode'
import RelationshipManagerCard from '../components/RelationshipManagerCard'
import type { StockStatus } from '../components/StatusPill'
import RequireBuyer from '../lib/require-buyer'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useRecentlyViewed } from '../lib/recently-viewed'

interface CatalogueSearch {
  q?: string
}

export const Route = createFileRoute('/catalogue')({
  component: CatalogueScreen,
  validateSearch: (search: Record<string, unknown>): CatalogueSearch => {
    // Article numbers are numeric ("710"), so the parser hands us a number for
    // ?q=710. Coerce to string rather than reject it (which would redirect away).
    const raw = search.q
    const q =
      typeof raw === 'string'
        ? raw
        : typeof raw === 'number'
          ? String(raw)
          : undefined
    return q && q.length > 0 ? { q } : {}
  },
})

/** Shape returned by the firewalled search RPC — sizes only, no labels/prices. */
interface SearchArticle {
  article_no: string
  name: string
  shade: string | null
  stock_status: string
  total_metres: number
  lot_count: number
  image_url: string | null
}

/**
 * The RPC already speaks the pill's vocabulary; older 'low'/'out' values are
 * mapped to their successors, and anything unknown falls back to sold out.
 */
function toStockStatus(value: string): StockStatus {
  if (value === 'in_stock') return 'in_stock'
  if (value === 'held' || value === 'low') return 'held'
  return 'sold_out'
}

type Mode = 'single' | 'bulk'

function CatalogueScreen() {
  const navigate = useNavigate()
  const { q } = Route.useSearch()

  // Single = the existing search + recently-viewed; Bulk = the multi-article
  // grid flow. Local-only, defaulting to the familiar single view.
  const [mode, setMode] = useState<Mode>('single')

  // The input is driven locally and debounced into the URL, so results survive
  // reloads/back-forward while typing stays snappy.
  const [input, setInput] = useState(q ?? '')

  // Keep the field in step when the query changes from outside (e.g. back nav).
  useEffect(() => {
    setInput(q ?? '')
  }, [q])

  useEffect(() => {
    const handle = setTimeout(() => {
      const trimmed = input.trim()
      if (trimmed === (q ?? '')) return
      void navigate({ to: '/catalogue', search: trimmed ? { q: trimmed } : {} })
    }, 300)
    return () => clearTimeout(handle)
  }, [input, q, navigate])

  const openArticle = (articleNo: string) => {
    void navigate({ to: '/article/$id', params: { id: articleNo } })
  }

  return (
    <RequireBuyer>
      <BuyerShell eyebrow="BRIXON LINE" title="Catalogue" activeTab="search">
        <div className="space-y-8">
          <ModeToggle mode={mode} onChange={setMode} />

          {mode === 'single' ? (
            <>
              <SearchScanInput
                value={input}
                onChange={setInput}
                onScanClick={() => void navigate({ to: '/scan' })}
                placeholder="Search article no."
              />

              {q ? (
                <SearchResults query={q} onOpen={openArticle} />
              ) : (
                <RecentlyViewed onOpen={openArticle} />
              )}
            </>
          ) : (
            <BulkMode />
          )}

          <RelationshipManagerCard />
        </div>
      </BuyerShell>
    </RequireBuyer>
  )
}

/** Single / Bulk segmented control — indigo fill on the active mode. */
function ModeToggle({
  mode,
  onChange,
}: {
  mode: Mode
  onChange: (mode: Mode) => void
}) {
  return (
    <div className="flex rounded-lg border border-selvedge bg-cloth p-1">
      {(['single', 'bulk'] as const).map((m) => (
        <button
          key={m}
          type="button"
          onClick={() => onChange(m)}
          aria-pressed={mode === m}
          className={`flex-1 rounded-md px-4 py-2 font-grotesk text-sm font-semibold capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo/40 ${
            mode === m
              ? 'bg-indigo text-cloth'
              : 'text-ink-soft hover:bg-indigo-wash'
          }`}
        >
          {m}
        </button>
      ))}
    </div>
  )
}

function RecentlyViewed({ onOpen }: { onOpen: (articleNo: string) => void }) {
  const { identity } = useAuth()
  const buyerId = identity?.kind === 'buyer' ? identity.buyerId : null
  const { items, loading, clear } = useRecentlyViewed(buyerId)

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
          Recently viewed
        </h2>
        {items.length > 0 ? (
          <button
            type="button"
            onClick={() => void clear()}
            className="-mr-1 px-1 py-0.5 font-mono text-[10px] uppercase tracking-widest text-thread transition-colors hover:text-out"
          >
            Clear
          </button>
        ) : null}
      </div>

      {loading ? null : items.length === 0 ? (
        <div className="py-16 text-center">
          <p className="font-grotesk text-sm text-ink-soft">
            Articles you view will appear here.
          </p>
        </div>
      ) : (
        <div className="border-t border-selvedge [&>button:last-child]:border-b-0">
          {items.map((article) => (
            <ArticleRow
              key={article.articleNo}
              articleNo={article.articleNo}
              name={article.name}
              totalMetres={article.totalMetres}
              status={article.status}
              swatchSeed={article.articleNo}
              imageUrl={article.imageUrl}
              variant="search"
              onClick={() => onOpen(article.articleNo)}
            />
          ))}
        </div>
      )}
    </section>
  )
}

type SearchState =
  | { phase: 'loading' }
  | { phase: 'error'; message: string }
  | { phase: 'ready'; rows: SearchArticle[] }

function SearchResults({
  query,
  onOpen,
}: {
  query: string
  onOpen: (articleNo: string) => void
}) {
  const [state, setState] = useState<SearchState>({ phase: 'loading' })

  useEffect(() => {
    let active = true
    setState({ phase: 'loading' })

    supabase
      .rpc('brixon_search_articles', { p_query: query })
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          setState({
            phase: 'error',
            message: "Couldn't load results. Please try again.",
          })
          return
        }
        setState({ phase: 'ready', rows: (data ?? []) as SearchArticle[] })
      })

    return () => {
      active = false
    }
  }, [query])

  if (state.phase === 'loading') {
    return (
      <section className="space-y-4">
        <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
          Searching…
        </h2>
        <SkeletonLedger rows={4} />
      </section>
    )
  }

  if (state.phase === 'error') {
    return (
      <div className="py-16 text-center">
        <p className="font-grotesk text-sm text-out">{state.message}</p>
      </div>
    )
  }

  const { rows } = state

  if (rows.length === 0) {
    return (
      <div className="py-16 text-center">
        <p className="font-grotesk text-sm text-ink-soft">
          No fabrics match “{query}”.
        </p>
        <p className="mt-2 font-mono text-[11px] uppercase tracking-widest text-thread">
          Check the article number
        </p>
      </div>
    )
  }

  return (
    <section className="space-y-4">
      <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
        {rows.length} {rows.length === 1 ? 'match' : 'matches'} · sorted by stock
      </h2>

      <div className="border-t border-selvedge [&>button:last-child]:border-b-0">
        {rows.map((row) => (
          <ArticleRow
            key={row.article_no}
            articleNo={row.article_no}
            name={row.name}
            totalMetres={row.total_metres}
            status={toStockStatus(row.stock_status)}
            lotCount={row.lot_count}
            swatchSeed={row.article_no}
            imageUrl={row.image_url}
            variant="search"
            onClick={() => onOpen(row.article_no)}
          />
        ))}
      </div>

      <p className="pt-2 text-center font-mono text-[10px] uppercase tracking-[0.25em] text-thread">
        — end of results —
      </p>
    </section>
  )
}

/**
 * Loading placeholder that mirrors ArticleRow's silhouette (thumb + two lines +
 * trailing figure) so the ledger holds its shape while results resolve.
 */
function SkeletonLedger({ rows }: { rows: number }) {
  return (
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
          <div className="h-4 w-10 animate-pulse rounded bg-selvedge/40" />
        </div>
      ))}
    </div>
  )
}
