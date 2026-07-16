import { useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Search } from 'lucide-react'
import AdminShell from '../../../components/AdminShell'
import Swatch from '../../../components/Swatch'
import Toggle from '../../../components/Toggle'
import RequireAdmin from '../../../lib/require-admin'
import { useAuth } from '../../../lib/auth'
import { supabase } from '../../../lib/supabase'

export const Route = createFileRoute('/admin/articles/')({
  component: AdminArticlesScreen,
})

// Deployed schema handles: the BRIXON article catalogue and its buyer-visibility
// flags. The article name lives in the `item` column, and BRIXON articles span
// several brand variants ('BRIXON-VIN', 'BRIXON 150', 'Brixon', …), so the brand
// is matched case-insensitively with a trailing wildcard.
const ARTICLES_TABLE = 'articles'
const BRAND_COL = 'brand'
const BRAND_VALUE = 'BRIXON%'
const RESULT_LIMIT = 50

interface ArticleMeta {
  article_no: string
  item: string | null
}

interface VisibilityRow {
  article_no: string
  in_catalogue: boolean
}

type Filter = 'all' | 'visible' | 'hidden'

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'visible', label: 'Visible only' },
  { key: 'hidden', label: 'Hidden only' },
]

function AdminArticlesScreen() {
  return (
    <RequireAdmin>
      <AdminArticlesView />
    </RequireAdmin>
  )
}

function AdminArticlesView() {
  const { user } = useAuth()
  const adminId = user?.id ?? null

  const [searchInput, setSearchInput] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  const [results, setResults] = useState<ArticleMeta[]>([])
  const [visible, setVisible] = useState<Record<string, boolean>>({})
  const [hasMore, setHasMore] = useState(false)
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  const [visibleCount, setVisibleCount] = useState<number | null>(null)
  const [totalCount, setTotalCount] = useState<number | null>(null)

  // Summary counts — count-only queries (head: true), no rows pulled.
  useEffect(() => {
    let active = true
    const run = async () => {
      const [visRes, totalRes] = await Promise.all([
        supabase
          .from('brixon_article_visibility')
          .select('*', { count: 'exact', head: true })
          .eq('in_catalogue', true),
        supabase
          .from(ARTICLES_TABLE)
          .select('*', { count: 'exact', head: true })
          .ilike(BRAND_COL, BRAND_VALUE),
      ])
      if (!active) return
      setVisibleCount(visRes.count ?? 0)
      setTotalCount(totalRes.count ?? 0)
    }
    void run()
    return () => {
      active = false
    }
  }, [])

  // Debounce the search box into the query that actually fetches.
  useEffect(() => {
    const handle = setTimeout(() => setQuery(searchInput.trim()), 300)
    return () => clearTimeout(handle)
  }, [searchInput])

  // Search BRIXON articles (never the full 4,392 — always a filtered page).
  useEffect(() => {
    if (!query) {
      setResults([])
      setVisible({})
      setHasMore(false)
      return
    }

    let active = true
    setSearching(true)
    setSearchError(null)

    const run = async () => {
      // Neutralise characters that would break the PostgREST or() filter.
      const safe = query.replace(/[,()*%]/g, ' ').trim()

      const { data, error } = await supabase
        .from(ARTICLES_TABLE)
        .select('article_no, item')
        .ilike(BRAND_COL, BRAND_VALUE)
        .or(`article_no.ilike.%${safe}%,item.ilike.%${safe}%`)
        .limit(RESULT_LIMIT + 1)

      if (!active) return
      if (error) {
        setSearchError("Couldn't search articles. Please try again.")
        setSearching(false)
        return
      }

      const rows = (data ?? []) as ArticleMeta[]
      const more = rows.length > RESULT_LIMIT
      const page = rows.slice(0, RESULT_LIMIT)

      const visMap: Record<string, boolean> = {}
      if (page.length > 0) {
        const { data: visRows } = await supabase
          .from('brixon_article_visibility')
          .select('article_no, in_catalogue')
          .in(
            'article_no',
            page.map((r) => r.article_no),
          )
        if (!active) return
        for (const row of (visRows ?? []) as VisibilityRow[]) {
          visMap[row.article_no] = Boolean(row.in_catalogue)
        }
      }

      setResults(page)
      setVisible(visMap)
      setHasMore(more)
      setSearching(false)
    }

    void run()
    return () => {
      active = false
    }
  }, [query])

  const toggleVisibility = async (articleNo: string) => {
    if (!adminId) return
    const next = !(visible[articleNo] ?? false)

    // Optimistic: flip the row and nudge the summary count.
    setVisible((prev) => ({ ...prev, [articleNo]: next }))
    setVisibleCount((prev) => (prev == null ? prev : prev + (next ? 1 : -1)))
    setSaveError(null)

    // Upsert on article_no so it works whether or not a row already exists.
    const { error } = await supabase.from('brixon_article_visibility').upsert(
      { article_no: articleNo, in_catalogue: next, updated_by: adminId },
      { onConflict: 'article_no' },
    )

    if (error) {
      setVisible((prev) => ({ ...prev, [articleNo]: !next }))
      setVisibleCount((prev) => (prev == null ? prev : prev - (next ? 1 : -1)))
      setSaveError("Couldn't update visibility. Please try again.")
    }
  }

  const shown = results.filter((article) => {
    const isVisible = visible[article.article_no] ?? false
    if (filter === 'visible') return isVisible
    if (filter === 'hidden') return !isVisible
    return true
  })

  return (
    <AdminShell eyebrow="Brixon Admin" title="Catalogue" activeTab="articles">
      <div className="space-y-6">
        {/* SUMMARY */}
        <p className="font-mono text-sm text-thread">
          <span className="text-ink">{visibleCount ?? '—'}</span> articles
          visible of{' '}
          <span className="text-ink">{totalCount ?? '—'}</span> total BRIXON
          articles
        </p>

        {/* BUYER FIELD VISIBILITY */}
        <FieldVisibilityPanel />

        {/* SEARCH */}
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-thread">
            <Search size={18} />
          </span>
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search article number or name…"
            className="w-full rounded-lg border border-selvedge bg-cloth py-3 pl-10 pr-3 font-grotesk text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
          />
        </div>

        {/* FILTER CHIPS */}
        <div className="flex flex-wrap gap-2">
          {FILTERS.map(({ key, label }) => {
            const isActive = key === filter
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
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

        {saveError ? (
          <p className="font-grotesk text-sm text-out">{saveError}</p>
        ) : null}

        {/* RESULTS */}
        {!query ? (
          <p className="rounded-xl border border-dashed border-selvedge bg-cloth px-4 py-10 text-center font-grotesk text-sm text-thread">
            Search by article number or name to curate the catalogue.
          </p>
        ) : searching ? (
          <p className="font-mono text-xs uppercase tracking-widest text-thread">
            Searching…
          </p>
        ) : searchError ? (
          <p className="rounded-xl border border-selvedge bg-cloth px-4 py-6 text-center font-grotesk text-sm text-out">
            {searchError}
          </p>
        ) : shown.length === 0 ? (
          <p className="rounded-xl border border-dashed border-selvedge bg-cloth px-4 py-10 text-center font-grotesk text-sm text-thread">
            {results.length === 0
              ? 'No BRIXON articles match.'
              : 'No articles in this filter.'}
          </p>
        ) : (
          <div className="space-y-2">
            {shown.map((article) => {
              const isVisible = visible[article.article_no] ?? false
              return (
                <div
                  key={article.article_no}
                  className="flex items-center gap-3 rounded-xl border border-selvedge bg-cloth p-3"
                >
                  <Swatch seed={article.article_no} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="font-mono text-sm font-bold text-ink">
                      {article.article_no}
                    </div>
                    <div className="truncate font-grotesk text-sm text-ink-soft">
                      {article.item ?? 'Unnamed article'}
                    </div>
                  </div>
                  <span className="font-mono text-[11px] uppercase tracking-widest text-thread">
                    {isVisible ? 'In catalogue' : 'Hidden'}
                  </span>
                  <Toggle
                    on={isVisible}
                    onChange={() => void toggleVisibility(article.article_no)}
                    ariaLabel={`Toggle ${article.article_no} in catalogue`}
                  />
                </div>
              )
            })}

            {hasMore ? (
              <p className="pt-1 text-center font-mono text-[11px] uppercase tracking-widest text-thread">
                Showing first {RESULT_LIMIT} — refine your search for more
              </p>
            ) : null}
          </div>
        )}
      </div>
    </AdminShell>
  )
}

// The four global buyer-visible fields, in display order. Keys match the
// brixon_field_visibility.field_key column exactly.
const FIELD_LABELS: { key: string; label: string }[] = [
  { key: 'width', label: 'Width' },
  { key: 'composition', label: 'Composition' },
  { key: 'made_in', label: 'Made In' },
  { key: 'wholesale_price', label: 'Wholesale price' },
]

function FieldVisibilityPanel() {
  const [visible, setVisible] = useState<Record<string, boolean>>({})
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    setLoadError(null)
    supabase
      .from('brixon_field_visibility')
      .select('field_key, visible_to_buyers')
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          setLoadError("Couldn't load field visibility. Please try again.")
          setLoading(false)
          return
        }
        const map: Record<string, boolean> = {}
        for (const row of (data ?? []) as {
          field_key: string
          visible_to_buyers: boolean
        }[]) {
          map[row.field_key] = Boolean(row.visible_to_buyers)
        }
        setVisible(map)
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const toggleField = async (key: string) => {
    const next = !(visible[key] ?? false)

    // Optimistic flip; revert on failure.
    setVisible((prev) => ({ ...prev, [key]: next }))
    setSaveError(null)

    const { error } = await supabase
      .from('brixon_field_visibility')
      .update({ visible_to_buyers: next, updated_at: new Date().toISOString() })
      .eq('field_key', key)

    if (error) {
      setVisible((prev) => ({ ...prev, [key]: !next }))
      setSaveError("Couldn't update visibility. Please try again.")
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-selvedge bg-cloth p-5">
      <h2 className="font-mono text-xs uppercase tracking-widest text-thread">
        Buyer field visibility
      </h2>
      <p className="font-grotesk text-sm text-ink-soft">
        Controls which fields buyers see across the catalogue. Wholesale price
        shows &ldquo;Price on request&rdquo; when a price isn&rsquo;t set.
      </p>

      {loading ? (
        <p className="font-mono text-xs uppercase tracking-widest text-thread">
          Loading…
        </p>
      ) : loadError ? (
        <p className="font-grotesk text-sm text-out">{loadError}</p>
      ) : (
        <div className="divide-y divide-selvedge">
          {FIELD_LABELS.map(({ key, label }) => (
            <div
              key={key}
              className="flex items-center justify-between gap-4 py-3"
            >
              <span className="font-grotesk text-sm text-ink">{label}</span>
              <Toggle
                on={visible[key] ?? false}
                onChange={() => void toggleField(key)}
                ariaLabel={`Toggle ${label} visibility for buyers`}
              />
            </div>
          ))}
        </div>
      )}

      {saveError ? (
        <p className="font-grotesk text-sm text-out">{saveError}</p>
      ) : null}
    </section>
  )
}
