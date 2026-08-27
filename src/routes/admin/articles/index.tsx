import { useCallback, useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Check, Eye, Pencil, RotateCcw, Search, X } from 'lucide-react'
import AdminShell from '../../../components/AdminShell'
import Swatch from '../../../components/Swatch'
import Toggle from '../../../components/Toggle'
import IconButton from '../../../components/IconButton'
import BuyerArticleView, {
  type BuyerArticle,
} from '../../../components/BuyerArticleView'
import RequireAdmin from '../../../lib/require-admin'
import { RequirePermission } from '../../../lib/require-permission'
import { useAdminPermissions } from '../../../lib/admin-permissions'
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
  image_url: string | null
  brixon_wholesale_price: number | null
  price_manually_set: boolean | null
}

interface VisibilityRow {
  article_no: string
  in_catalogue: boolean
}

interface PriceState {
  price: number | null
  manual: boolean
}

/** "6,250" — grouped rupees; whole amounts drop the decimals. */
function rupees(value: number): string {
  return value.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  })
}

/** Turn the price RPC's coded errors into a calm, readable line. */
function priceErrorMessage(raw: string): string {
  if (raw.includes('not_admin')) {
    return 'You do not have permission to edit prices.'
  }
  if (raw.includes('invalid_price')) {
    return 'Enter a price of zero or more.'
  }
  if (raw.includes('article_not_found')) {
    return 'That article was not found.'
  }
  return 'Couldn’t update the price. Please try again.'
}

/** Turn the bulk-visibility RPCs' coded errors into a calm, readable line. */
function bulkErrorMessage(raw: string): string {
  if (raw.includes('not_admin')) {
    return 'You do not have permission to change visibility.'
  }
  if (raw.includes('invalid_range')) {
    return 'Enter a valid range — the end must be the same or higher than the start.'
  }
  if (raw.includes('no_articles')) {
    return 'No matching articles to update.'
  }
  return 'Couldn’t update visibility. Please try again.'
}

/** "6 articles shown in catalogue." — the shared bulk-result confirmation. */
function bulkNotice(count: number, next: boolean): string {
  const noun = count === 1 ? 'article' : 'articles'
  return `${count} ${noun} ${next ? 'shown in' : 'hidden from'} catalogue.`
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
      <RequirePermission
        has={(p) => p.manage_catalogue}
        tab="articles"
        title="Catalogue"
      >
        <AdminArticlesView />
      </RequirePermission>
    </RequireAdmin>
  )
}

function AdminArticlesView() {
  const { user } = useAuth()
  const permissions = useAdminPermissions()
  const canEditPrice = permissions.manage_pricing
  const adminId = user?.id ?? null

  const [searchInput, setSearchInput] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  const [results, setResults] = useState<ArticleMeta[]>([])
  const [visible, setVisible] = useState<Record<string, boolean>>({})
  const [prices, setPrices] = useState<Record<string, PriceState>>({})
  const [hasMore, setHasMore] = useState(false)
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  const [visibleCount, setVisibleCount] = useState<number | null>(null)
  const [totalCount, setTotalCount] = useState<number | null>(null)

  // Bumping this counter re-runs the results fetch below — used to refresh the
  // view after a bulk operation so any loaded rows reflect the new state.
  const [reloadKey, setReloadKey] = useState(0)

  // Row-selection state for the results-list bulk actions.
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkError, setBulkError] = useState<string | null>(null)
  const [bulkResult, setBulkResult] = useState<string | null>(null)

  // Which article, if any, is open in the read-only "See buyer view" preview.
  const [previewArticleNo, setPreviewArticleNo] = useState<string | null>(null)

  // Summary counts — count-only queries (head: true), no rows pulled. Kept as a
  // callback so bulk operations can refresh the "N visible of M" line.
  const loadCounts = useCallback(async () => {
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
    setVisibleCount(visRes.count ?? 0)
    setTotalCount(totalRes.count ?? 0)
  }, [])

  useEffect(() => {
    void loadCounts()
  }, [loadCounts])

  // Debounce the search box into the query that actually fetches.
  useEffect(() => {
    const handle = setTimeout(() => setQuery(searchInput.trim()), 300)
    return () => clearTimeout(handle)
  }, [searchInput])

  // Search BRIXON articles (never the full 4,392 — always a filtered page).
  useEffect(() => {
    // A fresh page invalidates any prior row selection.
    setSelected(new Set())

    if (!query) {
      setResults([])
      setVisible({})
      setPrices({})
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
        .select(
          'article_no, item, image_url, brixon_wholesale_price, price_manually_set',
        )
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

      const priceMap: Record<string, PriceState> = {}
      for (const row of page) {
        priceMap[row.article_no] = {
          price: row.brixon_wholesale_price,
          manual: Boolean(row.price_manually_set),
        }
      }

      setResults(page)
      setVisible(visMap)
      setPrices(priceMap)
      setHasMore(more)
      setSearching(false)
    }

    void run()
    return () => {
      active = false
    }
  }, [query, reloadKey])

  // Refresh both the summary counts and the loaded results page after a bulk op.
  const refreshView = useCallback(() => {
    setReloadKey((k) => k + 1)
    void loadCounts()
  }, [loadCounts])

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

  // Set or clear an article's manual price. p_price null clears the override so
  // the next "Apply bands" run refills it from the band. Returns the RPC's
  // snapshot ({ price, manually_set }) so the row reflects the true stored value.
  const savePrice = async (articleNo: string, value: number | null) => {
    const { data, error } = await supabase.rpc('brixon_set_article_price', {
      p_article_no: articleNo,
      p_price: value,
    })
    if (error) throw new Error(error.message)
    const row = data as { price: number | null; manually_set: boolean } | null
    setPrices((prev) => ({
      ...prev,
      [articleNo]: {
        price: row ? row.price : value,
        manual: Boolean(row?.manually_set),
      },
    }))
  }

  const toggleSelect = (articleNo: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(articleNo)) next.delete(articleNo)
      else next.add(articleNo)
      return next
    })
  }

  const clearSelection = () => setSelected(new Set())

  // Show/hide the specifically-selected article numbers via the bulk RPC.
  const bulkSetSelected = async (next: boolean) => {
    const ids = Array.from(selected)
    if (ids.length === 0 || bulkBusy) return
    setBulkBusy(true)
    setBulkError(null)
    setBulkResult(null)
    try {
      const { data, error } = await supabase.rpc('brixon_set_visibility_bulk', {
        p_article_nos: ids,
        p_in_catalogue: next,
      })
      if (error) throw new Error(error.message)
      const row = data as { articles_updated: number; in_catalogue: boolean } | null
      setBulkResult(bulkNotice(row?.articles_updated ?? 0, next))
      clearSelection()
      refreshView()
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err)
      setBulkError(bulkErrorMessage(raw))
    } finally {
      setBulkBusy(false)
    }
  }

  const shown = results.filter((article) => {
    const isVisible = visible[article.article_no] ?? false
    if (filter === 'visible') return isVisible
    if (filter === 'hidden') return !isVisible
    return true
  })

  // "Select all" operates on the currently-shown (post-filter) results only.
  const allSelected =
    shown.length > 0 && shown.every((a) => selected.has(a.article_no))

  const toggleSelectAll = () => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (shown.every((a) => next.has(a.article_no))) {
        for (const a of shown) next.delete(a.article_no)
      } else {
        for (const a of shown) next.add(a.article_no)
      }
      return next
    })
  }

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

        {/* BULK VISIBILITY BY RANGE */}
        <BulkRangePanel onDone={refreshView} />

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
          <div className="py-12 text-center">
            <p className="font-grotesk text-sm text-thread">
              Search by article number or name to curate the catalogue.
            </p>
          </div>
        ) : searching ? (
          <div className="py-12 text-center">
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              Searching…
            </p>
          </div>
        ) : searchError ? (
          <div className="py-12 text-center">
            <p className="font-grotesk text-sm text-out">{searchError}</p>
          </div>
        ) : shown.length === 0 ? (
          <div className="py-12 text-center">
            <p className="font-grotesk text-sm text-thread">
              {results.length === 0
                ? 'No BRIXON articles match.'
                : 'No articles in this filter.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {/* SELECT-ALL + BULK ACTION BAR */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 font-mono text-[11px] uppercase tracking-widest text-ink-soft">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleSelectAll}
                  className="h-4 w-4 accent-indigo"
                />
                Select all
              </label>
              {selected.size > 0 ? (
                <button
                  type="button"
                  onClick={clearSelection}
                  className="font-mono text-[11px] uppercase tracking-widest text-thread underline-offset-2 hover:text-ink"
                >
                  Clear selection
                </button>
              ) : null}
            </div>

            {selected.size > 0 ? (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo/30 bg-indigo-wash p-3">
                <span className="font-mono text-xs uppercase tracking-widest text-ink">
                  {selected.size} selected
                </span>
                <div className="flex-1" />
                <button
                  type="button"
                  onClick={() => void bulkSetSelected(true)}
                  disabled={bulkBusy}
                  className="rounded-lg bg-orange px-4 py-2 font-mono text-xs uppercase tracking-widest text-cloth transition hover:bg-orange-deep disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Show selected
                </button>
                <button
                  type="button"
                  onClick={() => void bulkSetSelected(false)}
                  disabled={bulkBusy}
                  className="rounded-lg border border-selvedge bg-paper px-4 py-2 font-mono text-xs uppercase tracking-widest text-ink-soft transition hover:bg-cloth disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Hide selected
                </button>
                {bulkBusy ? (
                  <span className="font-mono text-[11px] uppercase tracking-widest text-thread">
                    Working…
                  </span>
                ) : null}
              </div>
            ) : null}

            {bulkError ? (
              <p className="font-grotesk text-sm text-out">{bulkError}</p>
            ) : null}
            {bulkResult ? (
              <p className="font-grotesk text-sm text-ink-soft">{bulkResult}</p>
            ) : null}

            <div className="border-t border-selvedge [&>div:last-child]:border-b-0">
              {shown.map((article) => {
                const isVisible = visible[article.article_no] ?? false
                const priceState = prices[article.article_no] ?? {
                  price: article.brixon_wholesale_price,
                  manual: Boolean(article.price_manually_set),
                }
                return (
                  <div
                    key={article.article_no}
                    className="border-b border-selvedge px-1 py-3"
                  >
                    <div className="flex items-center gap-3">
                      <label className="relative flex flex-shrink-0 cursor-pointer before:absolute before:-inset-[14px] before:content-['']">
                        <input
                          type="checkbox"
                          checked={selected.has(article.article_no)}
                          onChange={() => toggleSelect(article.article_no)}
                          aria-label={`Select ${article.article_no}`}
                          className="h-4 w-4 accent-indigo"
                        />
                      </label>
                      <ArticleThumb
                        articleNo={article.article_no}
                        imageUrl={article.image_url}
                        name={article.item ?? article.article_no}
                      />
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
                        onChange={() =>
                          void toggleVisibility(article.article_no)
                        }
                        ariaLabel={`Toggle ${article.article_no} in catalogue`}
                      />
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-3 sm:pl-[52px]">
                      {canEditPrice ? (
                        <PriceEditor
                          articleNo={article.article_no}
                          state={priceState}
                          onSave={savePrice}
                        />
                      ) : (
                        <span aria-hidden />
                      )}
                      <button
                        type="button"
                        onClick={() => setPreviewArticleNo(article.article_no)}
                        className="inline-flex items-center gap-1 rounded-lg border border-selvedge bg-paper px-2.5 py-1 font-mono text-[11px] uppercase tracking-widest text-ink-soft transition hover:bg-indigo-wash"
                      >
                        <Eye size={12} />
                        See buyer view
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>

            {hasMore ? (
              <p className="text-center font-mono text-[11px] uppercase tracking-widest text-thread">
                Showing first {RESULT_LIMIT} — refine your search for more
              </p>
            ) : null}
          </div>
        )}
      </div>

      {previewArticleNo ? (
        <BuyerViewModal
          articleNo={previewArticleNo}
          onClose={() => setPreviewArticleNo(null)}
        />
      ) : null}
    </AdminShell>
  )
}

/**
 * A small article thumbnail — shows the real FTO photo when a usable URL is
 * present, falling back to the woven Swatch when it's absent or fails to load.
 * Mirrors how ArticleRow renders images in the buyer app.
 */
function ArticleThumb({
  articleNo,
  imageUrl,
  name,
}: {
  articleNo: string
  imageUrl: string | null
  name: string
}) {
  const [failed, setFailed] = useState(false)
  const url = imageUrl?.trim() ?? ''
  const showImage = url !== '' && !failed
  return showImage ? (
    <img
      src={url}
      alt={name}
      className="h-10 w-10 flex-shrink-0 rounded-md border border-selvedge object-cover"
      onError={() => setFailed(true)}
    />
  ) : (
    <Swatch seed={articleNo} size="sm" />
  )
}

/**
 * Per-article price control. Shows the current wholesale price with a "manual"
 * marker when it's a hand-set override (protected from band fills), lets the
 * desk edit it inline (→ brixon_set_article_price, which sets the manual flag),
 * and offers "Reset to band" on manual prices (→ price null, which clears the
 * flag so the next Apply bands refills it).
 */
function PriceEditor({
  articleNo,
  state,
  onSave,
}: {
  articleNo: string
  state: PriceState
  onSave: (articleNo: string, value: number | null) => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const beginEdit = () => {
    setInput(state.price == null ? '' : String(state.price))
    setError(null)
    setEditing(true)
  }

  const commit = async () => {
    if (busy) return
    const trimmed = input.trim()
    const value = Number(trimmed)
    if (trimmed === '' || !Number.isFinite(value) || value < 0) {
      setError('Enter a price of zero or more.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await onSave(articleNo, value)
      setEditing(false)
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err)
      setError(priceErrorMessage(raw))
    } finally {
      setBusy(false)
    }
  }

  const resetToBand = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await onSave(articleNo, null)
      setEditing(false)
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err)
      setError(priceErrorMessage(raw))
    } finally {
      setBusy(false)
    }
  }

  if (editing) {
    return (
      <div className="space-y-1.5">
        <div className="flex items-center gap-2">
          <span className="font-mono text-sm text-thread">Rs.</span>
          <input
            type="text"
            inputMode="decimal"
            autoFocus
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void commit()
              if (e.key === 'Escape') setEditing(false)
            }}
            placeholder="0"
            className="w-28 rounded-lg border border-selvedge bg-cloth px-3 py-1.5 font-mono text-sm text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
          />
          <button
            type="button"
            aria-label="Save price"
            onClick={() => void commit()}
            disabled={busy}
            className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-orange text-cloth transition before:absolute before:-inset-1.5 before:content-[''] hover:bg-orange-deep disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Check size={15} />
          </button>
          <button
            type="button"
            aria-label="Cancel"
            onClick={() => setEditing(false)}
            disabled={busy}
            className="relative flex h-8 w-8 items-center justify-center rounded-lg border border-selvedge bg-paper text-ink-soft transition before:absolute before:-inset-1.5 before:content-[''] hover:bg-indigo-wash disabled:cursor-not-allowed disabled:opacity-40"
          >
            <X size={15} />
          </button>
        </div>
        {error ? (
          <p className="font-grotesk text-xs text-out">{error}</p>
        ) : null}
      </div>
    )
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {state.price == null ? (
          <span className="font-grotesk text-sm italic text-thread">
            No price
          </span>
        ) : (
          <span className="font-mono text-sm text-ink">
            Rs. {rupees(state.price)}
            <span className="text-xs text-thread"> / mtr</span>
          </span>
        )}

        {state.manual ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-orange/40 bg-orange/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest text-orange">
            Manual
          </span>
        ) : state.price != null ? (
          <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-widest text-thread">
            Band
          </span>
        ) : null}

        <button
          type="button"
          onClick={beginEdit}
          className="inline-flex items-center gap-1 rounded-lg border border-selvedge bg-paper px-2.5 py-1 font-mono text-[11px] uppercase tracking-widest text-ink-soft transition hover:bg-indigo-wash"
        >
          <Pencil size={12} />
          {state.price == null ? 'Set price' : 'Edit'}
        </button>

        {state.manual ? (
          <button
            type="button"
            onClick={() => void resetToBand()}
            disabled={busy}
            className="inline-flex items-center gap-1 rounded-lg border border-selvedge bg-paper px-2.5 py-1 font-mono text-[11px] uppercase tracking-widest text-ink-soft transition hover:bg-indigo-wash disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RotateCcw size={12} />
            Reset to band
          </button>
        ) : null}
      </div>
      {error ? <p className="font-grotesk text-xs text-out">{error}</p> : null}
    </div>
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
      <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
        Buyer field visibility
      </h2>
      <p className="font-grotesk text-sm text-ink-soft">
        Controls which fields buyers see across the catalogue. Wholesale price
        shows &ldquo;Price on request&rdquo; when a price isn&rsquo;t set.
      </p>

      {loading ? (
        <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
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

/**
 * Range-based bulk visibility. Sets in_catalogue for every numeric BRIXON
 * article whose number falls between From and To (inclusive) in one RPC call.
 * Because a range can touch many articles, each action is confirmed first.
 * Calls onDone after a successful run so the summary and any loaded rows refresh.
 */
function BulkRangePanel({ onDone }: { onDone: () => void }) {
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<string | null>(null)

  const apply = async (next: boolean) => {
    if (busy) return
    const startText = start.trim()
    const endText = end.trim()
    const from = Number(startText)
    const to = Number(endText)

    if (
      startText === '' ||
      endText === '' ||
      !Number.isFinite(from) ||
      !Number.isFinite(to)
    ) {
      setResult(null)
      setError('Enter a start and end article number.')
      return
    }
    if (to < from) {
      setResult(null)
      setError('Enter a valid range — the end must be the same or higher than the start.')
      return
    }

    const verb = next ? 'show' : 'hide'
    if (
      !window.confirm(
        `This will ${verb} all articles from ${from} to ${to}. Continue?`,
      )
    ) {
      return
    }

    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const { data, error: rpcError } = await supabase.rpc(
        'brixon_set_visibility_by_range',
        {
          p_range_start: from,
          p_range_end: to,
          p_in_catalogue: next,
        },
      )
      if (rpcError) throw new Error(rpcError.message)
      const row = data as {
        articles_updated: number
        in_catalogue: boolean
      } | null
      setResult(bulkNotice(row?.articles_updated ?? 0, next))
      onDone()
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err)
      setError(bulkErrorMessage(raw))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-selvedge bg-cloth p-5">
      <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
        Bulk visibility by range
      </h2>
      <p className="font-grotesk text-sm text-ink-soft">
        Applies to all articles whose number falls in the range.
      </p>

      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1">
          <span className="block font-mono text-[10px] uppercase tracking-widest text-thread">
            From
          </span>
          <input
            type="text"
            inputMode="numeric"
            value={start}
            onChange={(e) => setStart(e.target.value)}
            placeholder="0"
            className="w-28 rounded-lg border border-selvedge bg-cloth px-3 py-1.5 font-mono text-sm text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
          />
        </label>
        <label className="space-y-1">
          <span className="block font-mono text-[10px] uppercase tracking-widest text-thread">
            To
          </span>
          <input
            type="text"
            inputMode="numeric"
            value={end}
            onChange={(e) => setEnd(e.target.value)}
            placeholder="0"
            className="w-28 rounded-lg border border-selvedge bg-cloth px-3 py-1.5 font-mono text-sm text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void apply(true)}
          disabled={busy}
          className="rounded-lg bg-orange px-4 py-2 font-mono text-xs uppercase tracking-widest text-cloth transition hover:bg-orange-deep disabled:cursor-not-allowed disabled:opacity-40"
        >
          Show in catalogue
        </button>
        <button
          type="button"
          onClick={() => void apply(false)}
          disabled={busy}
          className="rounded-lg border border-selvedge bg-paper px-4 py-2 font-mono text-xs uppercase tracking-widest text-ink-soft transition hover:bg-indigo-wash disabled:cursor-not-allowed disabled:opacity-40"
        >
          Hide from catalogue
        </button>
        {busy ? (
          <span className="font-mono text-[11px] uppercase tracking-widest text-thread">
            Working…
          </span>
        ) : null}
      </div>

      {error ? <p className="font-grotesk text-sm text-out">{error}</p> : null}
      {result ? (
        <p className="font-grotesk text-sm text-ink-soft">{result}</p>
      ) : null}
    </section>
  )
}

// The preview RPC returns the buyer article shape plus the catalogue flag, so
// the desk can see whether a real buyer would even reach this article.
interface BuyerPreview extends BuyerArticle {
  in_catalogue: boolean
}

type PreviewState =
  | { phase: 'loading' }
  | { phase: 'error' }
  | { phase: 'ready'; article: BuyerPreview }

/**
 * Read-only "See buyer view" QA preview. Fetches the buyer-shaped payload via
 * the admin-only brixon_get_article_as_buyer RPC and renders it through the
 * shared BuyerArticleView — no order or enquiry actions. Reuses the admin modal
 * idiom (fixed scrim, rounded panel, header with close, scrollable body).
 */
function BuyerViewModal({
  articleNo,
  onClose,
}: {
  articleNo: string
  onClose: () => void
}) {
  const [state, setState] = useState<PreviewState>({ phase: 'loading' })

  useEffect(() => {
    let active = true
    setState({ phase: 'loading' })
    supabase
      .rpc('brixon_get_article_as_buyer', { p_article_no: articleNo })
      .then(({ data, error }) => {
        if (!active) return
        const article = (data ?? null) as BuyerPreview | null
        if (error || !article) {
          setState({ phase: 'error' })
          return
        }
        setState({ phase: 'ready', article })
      })
    return () => {
      active = false
    }
  }, [articleNo])

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-ink/40"
      />
      <div className="relative z-10 flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-selvedge bg-paper shadow-xl sm:rounded-2xl">
        {/* HEADER */}
        <div className="flex items-center justify-between border-b border-selvedge px-5 py-4">
          <div>
            <h2 className="font-fraunces text-lg text-ink">Buyer view</h2>
            <div className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              {articleNo}
            </div>
          </div>
          <IconButton
            icon={<X size={18} />}
            ariaLabel="Close"
            variant="ghost"
            onClick={onClose}
          />
        </div>

        {/* BODY */}
        <div className="overflow-y-auto px-5 py-5">
          {state.phase === 'loading' ? (
            <p className="py-12 text-center font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              Loading…
            </p>
          ) : state.phase === 'error' ? (
            <p className="py-12 text-center font-grotesk text-sm text-out">
              Couldn’t load the buyer view. Please try again.
            </p>
          ) : (
            <div className="space-y-4">
              {!state.article.in_catalogue ? (
                <div className="rounded-lg border border-orange/40 bg-orange/10 px-4 py-3 font-grotesk text-sm text-orange">
                  ⚠ This article is currently HIDDEN from buyers.
                </div>
              ) : null}
              <BuyerArticleView article={state.article} />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
