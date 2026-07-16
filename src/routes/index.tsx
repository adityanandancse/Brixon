import { useEffect, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { SlidersHorizontal } from 'lucide-react'
import BuyerShell from '../components/BuyerShell'
import IconButton from '../components/IconButton'
import SearchScanInput from '../components/SearchScanInput'
import ArticleRow from '../components/ArticleRow'
import type { StockStatus } from '../components/StatusPill'
import RequireBuyer from '../lib/require-buyer'
import { supabase } from '../lib/supabase'
import { useRecentlyViewed } from '../lib/recently-viewed'

interface CatalogueSearch {
  q?: string
}

export const Route = createFileRoute('/')({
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

/** The RPC already speaks the pill's vocabulary; fall back to out-of-stock. */
function toStockStatus(value: string): StockStatus {
  return value === 'in_stock' || value === 'low' ? value : 'out'
}

function CatalogueScreen() {
  const navigate = useNavigate()
  const { q } = Route.useSearch()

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
      void navigate({ to: '/', search: trimmed ? { q: trimmed } : {} })
    }, 300)
    return () => clearTimeout(handle)
  }, [input, q, navigate])

  const openArticle = (articleNo: string) => {
    void navigate({ to: '/article/$id', params: { id: articleNo } })
  }

  return (
    <RequireBuyer>
      <BuyerShell
        eyebrow="BRIXON LINE"
        title="Catalogue"
        activeTab="search"
        rightSlot={
          <IconButton
            icon={<SlidersHorizontal size={18} />}
            ariaLabel="Filter articles"
            variant="ghost"
          />
        }
      >
        <div className="space-y-6">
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
        </div>
      </BuyerShell>
    </RequireBuyer>
  )
}

function RecentlyViewed({ onOpen }: { onOpen: (articleNo: string) => void }) {
  const { items, loading } = useRecentlyViewed()

  return (
    <section className="space-y-3">
      <h2 className="font-mono text-xs uppercase tracking-widest text-thread">
        Recently viewed
      </h2>

      {loading ? null : items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-selvedge bg-cloth px-4 py-8 text-center font-grotesk text-sm text-thread">
          Articles you view will appear here.
        </p>
      ) : (
        <div className="space-y-2">
          {items.map((article) => (
            <ArticleRow
              key={article.articleNo}
              articleNo={article.articleNo}
              name={article.name}
              totalMetres={article.totalMetres}
              status={article.status}
              swatchSeed={article.articleNo}
              imageUrl={article.imageUrl}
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
      <p className="font-mono text-xs uppercase tracking-widest text-thread">
        Searching…
      </p>
    )
  }

  if (state.phase === 'error') {
    return (
      <p className="rounded-xl border border-selvedge bg-cloth px-4 py-6 text-center font-grotesk text-sm text-out">
        {state.message}
      </p>
    )
  }

  const { rows } = state

  if (rows.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-selvedge bg-cloth px-4 py-8 text-center font-grotesk text-sm text-thread">
        No articles match.
      </p>
    )
  }

  return (
    <section className="space-y-3">
      <h2 className="font-mono text-xs uppercase tracking-widest text-thread">
        {rows.length} {rows.length === 1 ? 'match' : 'matches'} · sorted by stock
      </h2>

      <div className="space-y-2">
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
            onClick={() => onOpen(row.article_no)}
          />
        ))}
      </div>

      <p className="pt-1 text-center font-mono text-[11px] uppercase tracking-widest text-thread">
        — end of results —
      </p>
    </section>
  )
}
