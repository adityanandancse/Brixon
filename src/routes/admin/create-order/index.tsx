import { useEffect, useMemo, useRef, useState } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Building2, Plus, Search, Trash2, UserPlus, X } from 'lucide-react'
import AdminShell from '../../../components/AdminShell'
import PrimaryButton from '../../../components/PrimaryButton'
import GhostButton from '../../../components/GhostButton'
import IconButton from '../../../components/IconButton'
import InputField from '../../../components/InputField'
import RequireAdmin from '../../../lib/require-admin'
import { RequirePermission } from '../../../lib/require-permission'
import { useAdminPermissions } from '../../../lib/admin-permissions'
import { supabase } from '../../../lib/supabase'

export const Route = createFileRoute('/admin/create-order/')({
  component: AdminCreateOrderScreen,
})

/**
 * A client search hit from brixon_admin_search_clients. 'buyer' rows are already
 * Brixon clients (buyer_id set); 'party' rows are FTO ERP parties not yet linked
 * as Brixon clients (buyer_id null). Buyers sort first.
 */
interface ClientResult {
  kind: 'buyer' | 'party'
  is_buyer: boolean
  buyer_id: string | null
  party_id: string
  party_name: string
  contact_email: string | null
  status: string | null
}

/** The client currently chosen for this order, after any party-link step. */
interface SelectedClient {
  buyer_id: string
  party_name: string | null
  party_ref: string | null
  contact_email: string | null
  status: string | null
  /** True when this client was just linked from an FTO party (created now). */
  justLinked: boolean
}

/** A stock bundle for an article, as returned by brixon_admin_search_inventory. */
interface Bundle {
  bundle_label: string
  remaining: number
  location: string
}

/** An article with live stock + bundle detail, from brixon_admin_search_inventory. */
interface InventoryItem {
  article_no: string
  item_name: string
  shade: string | null
  list_price: number | null
  available_metres: number
  bundles: Bundle[]
}

/** One resolved line as returned by brixon_admin_place_order. */
interface OrderLine {
  article_no: string
  item_name: string
  metres: number
  base_rate: number | null
  discount_pct: number | null
  rate: number
  line_total: number
}

/** The success payload from brixon_admin_place_order. */
interface PlaceResult {
  order_ref: string
  enquiry_id: string | null
  pending_order_id: string
  buyer_id: string
  item_count: number
  grand_total: number
  lines: OrderLine[]
}

/** An item entry row — metres kept as raw text; the article locks once picked. */
interface ItemRow {
  key: number
  metres: string
  selected: InventoryItem | null
}

/** "6,250" — grouped rupees; whole amounts drop the decimals. */
function rupees(value: number): string {
  return value.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  })
}

/** "26.00" — metres to two places, the desk's stock convention. */
function metresLabel(value: number): string {
  return value.toFixed(2)
}

/** "20" / "12.5" — a discount percent, tidy with no trailing zeros. */
function pctLabel(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1)
}

/**
 * Debounce a fast-changing value (search text) so the RPC fires only after the
 * user pauses, not on every keystroke.
 */
function useDebouncedValue<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return debounced
}

/**
 * Turn the RPC's coded errors into a calm, readable line for the desk. When an
 * article is named in the code (not priced / not found), surface exactly which.
 */
function placeErrorMessage(raw: string): string {
  const notPriced = raw.match(/article_not_priced:([^\s"']+)/)
  if (notPriced) {
    return `Article ${notPriced[1]} has no price set — set a price before ordering it.`
  }
  const notFound = raw.match(/article_not_found:([^\s"']+)/)
  if (notFound) {
    return `Article ${notFound[1]} doesn’t exist.`
  }
  if (raw.includes('no_permission')) {
    return 'You don’t have permission to place orders.'
  }
  if (raw.includes('no_items')) {
    return 'Add at least one article with a quantity.'
  }
  if (raw.includes('buyer_not_found')) {
    return 'That client could not be found. Please pick the client again.'
  }
  if (raw.includes('invalid_item')) {
    return 'One of the items is invalid. Check its article number and metres.'
  }
  return 'Couldn’t place the order. Please try again.'
}

/** Coded errors from brixon_admin_create_client, made readable. */
function createClientErrorMessage(raw: string): string {
  if (raw.includes('no_permission')) {
    return 'You don’t have permission to add clients.'
  }
  if (raw.includes('party_id_required')) {
    return 'Party ID is required.'
  }
  if (raw.includes('party_name_required')) {
    return 'Party name is required.'
  }
  if (raw.includes('party_already_a_buyer')) {
    return 'That party is already a client.'
  }
  return 'Couldn’t add the client. Please try again.'
}

/** Coded errors from brixon_admin_link_party_as_buyer, made readable. */
function linkPartyErrorMessage(raw: string): string {
  if (raw.includes('party_not_found')) {
    return 'That FTO party could not be found. Please search again.'
  }
  if (raw.includes('no_permission')) {
    return 'You don’t have permission to add clients.'
  }
  return 'Couldn’t link that party. Please try again.'
}

/** Coded errors from brixon_set_article_price, made readable. */
function priceErrorMessage(raw: string): string {
  if (raw.includes('no_permission')) {
    return 'You don’t have permission to set prices.'
  }
  if (raw.includes('invalid_price')) {
    return 'Enter a valid price.'
  }
  if (raw.includes('article_not_found')) {
    return 'Article not found.'
  }
  return 'Couldn’t set the price. Please try again.'
}

function AdminCreateOrderScreen() {
  return (
    <RequireAdmin>
      <RequirePermission
        has={(p) => p.manage_orders}
        tab="create-order"
        title="Create order"
      >
        <AdminCreateOrderView />
      </RequirePermission>
    </RequireAdmin>
  )
}

function AdminCreateOrderView() {
  const navigate = useNavigate()
  const permissions = useAdminPermissions()

  // Clients — a combined search over Brixon buyers + FTO parties (debounced).
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search, 250)
  const [clientResults, setClientResults] = useState<ClientResult[]>([])
  const [clientsLoading, setClientsLoading] = useState(false)
  const [clientsError, setClientsError] = useState<string | null>(null)
  const [selectedClient, setSelectedClient] = useState<SelectedClient | null>(null)
  const [linkingPartyId, setLinkingPartyId] = useState<string | null>(null)
  const [clientActionError, setClientActionError] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)

  // Items — start with three empty rows; keys stay stable across edits.
  const rowSeq = useRef(0)
  const makeRow = (): ItemRow => ({
    key: rowSeq.current++,
    metres: '',
    selected: null,
  })
  const [rows, setRows] = useState<ItemRow[]>(() => [
    makeRow(),
    makeRow(),
    makeRow(),
  ])

  const [note, setNote] = useState('')
  const [placing, setPlacing] = useState(false)
  const [placeError, setPlaceError] = useState<string | null>(null)
  const [result, setResult] = useState<PlaceResult | null>(null)

  const selectedBuyerId = selectedClient?.buyer_id ?? null

  // Run the combined client search whenever the debounced query changes and no
  // client is chosen yet. Empty query clears results without calling the RPC.
  useEffect(() => {
    if (selectedClient) return
    const q = debouncedSearch.trim()
    if (q === '') {
      setClientResults([])
      setClientsLoading(false)
      setClientsError(null)
      return
    }
    let active = true
    setClientsLoading(true)
    setClientsError(null)
    supabase
      .rpc('brixon_admin_search_clients', { p_query: q })
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          console.error('brixon_admin_search_clients failed', error)
          setClientsError('Couldn’t search clients. Please try again.')
          setClientResults([])
          setClientsLoading(false)
          return
        }
        setClientResults((data ?? []) as ClientResult[])
        setClientsLoading(false)
      })
    return () => {
      active = false
    }
  }, [debouncedSearch, selectedClient])

  // A row counts once an article is selected and metres > 0.
  const validRows = useMemo(
    () =>
      rows
        .filter((r) => {
          const n = Number(r.metres)
          return r.selected != null && Number.isFinite(n) && n > 0
        })
        .map((r) => ({
          article_no: (r.selected as InventoryItem).article_no,
          metres: Number(r.metres),
        })),
    [rows],
  )

  const canPlace = selectedBuyerId != null && validRows.length > 0 && !placing

  const setRowMetres = (key: number, value: string) =>
    setRows((prev) =>
      prev.map((r) => (r.key === key ? { ...r, metres: value } : r)),
    )

  const setRowSelected = (key: number, item: InventoryItem) =>
    setRows((prev) =>
      prev.map((r) => (r.key === key ? { ...r, selected: item } : r)),
    )

  const clearRowSelected = (key: number) =>
    setRows((prev) =>
      prev.map((r) => (r.key === key ? { ...r, selected: null } : r)),
    )

  // Reflect a just-saved Brixon price on the row without re-searching inventory.
  const setRowPrice = (key: number, price: number) =>
    setRows((prev) =>
      prev.map((r) =>
        r.key === key && r.selected != null
          ? { ...r, selected: { ...r.selected, list_price: price } }
          : r,
      ),
    )

  const addRow = () => setRows((prev) => [...prev, makeRow()])

  const removeRow = (key: number) =>
    setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.key !== key) : prev))

  // Pick an existing Brixon client directly.
  const selectBuyer = (r: ClientResult) => {
    if (r.buyer_id == null) return
    setClientActionError(null)
    setSelectedClient({
      buyer_id: r.buyer_id,
      party_name: r.party_name,
      party_ref: r.party_id,
      contact_email: r.contact_email,
      status: r.status,
      justLinked: false,
    })
    setSearch('')
  }

  // Pick an FTO party: link it as a Brixon client, then select the new buyer_id.
  const selectParty = async (r: ClientResult) => {
    if (linkingPartyId) return
    setLinkingPartyId(r.party_id)
    setClientActionError(null)
    const { data, error } = await supabase.rpc('brixon_admin_link_party_as_buyer', {
      p_party_id: r.party_id,
    })
    if (error || !data) {
      setClientActionError(linkPartyErrorMessage(error?.message ?? ''))
      setLinkingPartyId(null)
      return
    }
    const res = data as {
      buyer_id: string
      fto_party_no: string | null
      party_name: string | null
      created: boolean
    }
    setSelectedClient({
      buyer_id: res.buyer_id,
      party_name: res.party_name ?? r.party_name,
      party_ref: res.fto_party_no ?? r.party_id,
      contact_email: r.contact_email,
      status: r.status,
      justLinked: res.created,
    })
    setLinkingPartyId(null)
    setSearch('')
  }

  const clearSelectedClient = () => {
    setSelectedClient(null)
    setClientActionError(null)
    setSearch('')
  }

  // A brand-new client created through the modal (exists in neither system).
  const onClientCreated = (created: {
    buyer_id: string
    party_name: string | null
    party_ref: string | null
    contact_email: string | null
    status: string | null
  }) => {
    setSelectedClient({
      buyer_id: created.buyer_id,
      party_name: created.party_name,
      party_ref: created.party_ref,
      contact_email: created.contact_email,
      status: created.status,
      justLinked: false,
    })
    setSearch('')
    setAddOpen(false)
  }

  const placeOrder = async () => {
    if (!canPlace || selectedBuyerId == null) return
    setPlacing(true)
    setPlaceError(null)
    const { data, error } = await supabase.rpc('brixon_admin_place_order', {
      p_buyer_id: selectedBuyerId,
      p_items: validRows,
      p_note: note.trim() || null,
    })
    if (error || !data) {
      // Keep every entered value intact so nothing has to be retyped.
      setPlaceError(placeErrorMessage(error?.message ?? ''))
      setPlacing(false)
      return
    }
    setResult(data as PlaceResult)
    setPlacing(false)
  }

  // "Place another order" — a blank slate for the next phone/WhatsApp call.
  const resetForm = () => {
    setResult(null)
    setPlaceError(null)
    setSelectedClient(null)
    setClientActionError(null)
    setSearch('')
    setNote('')
    rowSeq.current = 0
    setRows([makeRow(), makeRow(), makeRow()])
  }

  // ---- SUCCESS ------------------------------------------------------------
  if (result) {
    return (
      <AdminShell eyebrow="Brixon Admin" title="Create order" activeTab="create-order">
        <OrderResultPanel
          result={result}
          onAnother={resetForm}
          onViewOrders={() => void navigate({ to: '/admin/orders' })}
        />
      </AdminShell>
    )
  }

  const showClientResults =
    clientsLoading || clientsError != null || debouncedSearch.trim() !== ''

  return (
    <AdminShell eyebrow="Brixon Admin" title="Create order" activeTab="create-order">
      <div className="space-y-8">
        <p className="font-grotesk text-sm text-ink-soft">
          Place an order on behalf of a client who ordered by phone or WhatsApp.
          Pricing is resolved automatically from each article’s price and the
          client’s party discounts.
        </p>

        {/* SECTION 1 — CLIENT */}
        <section className="space-y-3">
          <SectionHeading step="1" title="Client" />

          {selectedClient ? (
            <div className="space-y-2">
              <div className="flex items-start gap-3 rounded-xl border border-indigo/30 bg-indigo-wash px-4 py-3.5">
                <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-cloth text-indigo">
                  <Building2 size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-fraunces text-base text-ink">
                    {selectedClient.party_name ?? 'Unnamed party'}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
                    Party {selectedClient.party_ref ?? '—'}
                    {selectedClient.contact_email
                      ? ` · ${selectedClient.contact_email}`
                      : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={clearSelectedClient}
                  className="flex-shrink-0 font-mono text-[11px] uppercase tracking-widest text-indigo transition hover:underline"
                >
                  Change
                </button>
              </div>
              {selectedClient.justLinked ? (
                <p className="rounded-lg border border-selvedge bg-cloth px-3 py-2.5 font-grotesk text-xs text-ink-soft">
                  Linked as a Brixon client — you can invite them to the app later
                  from Buyers.
                </p>
              ) : null}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-col gap-2 sm:flex-row">
                <label className="relative block flex-1">
                  <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-thread">
                    <Search size={16} />
                  </span>
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search clients & FTO parties by name or party no."
                    aria-label="Search clients"
                    className="w-full rounded-lg border border-selvedge bg-cloth py-2.5 pl-10 pr-3 font-grotesk text-sm text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
                  />
                </label>
                <GhostButton
                  onClick={() => setAddOpen(true)}
                  icon={<UserPlus size={16} />}
                >
                  Add new client
                </GhostButton>
              </div>

              {clientActionError ? (
                <p className="rounded-lg border border-out/30 bg-out/5 px-3 py-2 font-grotesk text-sm text-out">
                  {clientActionError}
                </p>
              ) : null}

              {showClientResults ? (
                <div className="overflow-hidden rounded-xl border border-selvedge bg-cloth">
                  {clientsLoading ? (
                    <div className="px-4 py-6 font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
                      Searching…
                    </div>
                  ) : clientsError ? (
                    <div className="px-4 py-6 font-grotesk text-sm text-out">
                      {clientsError}
                    </div>
                  ) : clientResults.length === 0 ? (
                    <div className="px-4 py-6 font-grotesk text-sm text-thread">
                      No clients or FTO parties match that search.
                    </div>
                  ) : (
                    <div className="max-h-72 overflow-y-auto">
                      {clientResults.map((r) => {
                        const linking = linkingPartyId === r.party_id
                        return (
                          <button
                            key={`${r.kind}-${r.party_id}`}
                            type="button"
                            disabled={linkingPartyId != null}
                            onClick={() =>
                              r.is_buyer ? selectBuyer(r) : void selectParty(r)
                            }
                            className="flex w-full items-center justify-between gap-3 border-b border-selvedge px-4 py-3 text-left transition last:border-b-0 hover:bg-indigo-wash disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <span className="min-w-0">
                              <span className="block truncate font-grotesk text-sm text-ink">
                                {r.party_name}
                              </span>
                              <span className="block truncate font-mono text-[11px] uppercase tracking-[0.15em] text-thread">
                                Party {r.party_id}
                                {r.contact_email ? ` · ${r.contact_email}` : ''}
                              </span>
                            </span>
                            <span className="flex-shrink-0">
                              {linking ? (
                                <span className="font-mono text-[10px] uppercase tracking-widest text-thread">
                                  Linking…
                                </span>
                              ) : (
                                <ClientKindBadge kind={r.kind} />
                              )}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <p className="font-grotesk text-xs text-thread">
                  Search by party name or number to find a Brixon client or an FTO
                  party.
                </p>
              )}
            </div>
          )}
        </section>

        {/* SECTION 2 — ITEMS */}
        <section className="space-y-3">
          <SectionHeading step="2" title="Items" />
          <p className="font-grotesk text-xs text-thread">
            Search each article to see live stock and bundles. Prices are resolved
            on submit — nothing is priced here.
          </p>

          <div className="space-y-4">
            {rows.map((row) => (
              <ItemRowEditor
                key={row.key}
                row={row}
                canRemove={rows.length > 1}
                canSetPrice={permissions.manage_pricing}
                onSelect={(item) => setRowSelected(row.key, item)}
                onClear={() => clearRowSelected(row.key)}
                onMetres={(value) => setRowMetres(row.key, value)}
                onPriceSet={(price) => setRowPrice(row.key, price)}
                onRemove={() => removeRow(row.key)}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={addRow}
            className="inline-flex items-center gap-2 rounded-lg border border-selvedge bg-paper px-3 py-2 font-mono text-xs uppercase tracking-widest text-ink-soft transition hover:bg-indigo-wash"
          >
            <Plus size={14} />
            Add row
          </button>
        </section>

        {/* SECTION 3 — NOTE + PLACE */}
        <section className="space-y-3">
          <SectionHeading step="3" title="Note & place" />
          <label className="block space-y-1.5">
            <span className="block font-grotesk text-sm text-ink-soft">
              Note <span className="text-thread">(optional)</span>
            </span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              placeholder="e.g. WhatsApp order from Mr. Sharma"
              className="w-full resize-none rounded-lg border border-selvedge bg-cloth p-3 font-grotesk text-sm text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
            />
          </label>

          {placeError ? (
            <p className="rounded-lg border border-out/30 bg-out/5 px-3 py-2 font-grotesk text-sm text-out">
              {placeError}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <PrimaryButton onClick={() => void placeOrder()} disabled={!canPlace}>
              {placing ? 'Placing…' : 'Place order'}
            </PrimaryButton>
            <span className="font-mono text-[11px] uppercase tracking-widest text-thread">
              {selectedBuyerId == null
                ? 'Select a client to continue'
                : `${validRows.length} ${
                    validRows.length === 1 ? 'item' : 'items'
                  } ready`}
            </span>
          </div>
        </section>
      </div>

      {addOpen ? (
        <AddClientModal
          onClose={() => setAddOpen(false)}
          onCreated={onClientCreated}
        />
      ) : null}
    </AdminShell>
  )
}

// ---- CLIENT KIND BADGE -----------------------------------------------------

/** Distinguishes an existing Brixon client from an FTO-only party. */
function ClientKindBadge({ kind }: { kind: 'buyer' | 'party' }) {
  if (kind === 'buyer') {
    return (
      <span className="rounded-full border border-indigo/30 bg-cloth px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest text-indigo">
        Brixon client
      </span>
    )
  }
  return (
    <span className="rounded-full border border-selvedge bg-paper px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest text-thread">
      FTO party
    </span>
  )
}

// ---- ITEM ROW EDITOR -------------------------------------------------------

/**
 * One order line: a debounced inventory search that locks to an article on
 * selection, showing live stock in the list and full bundle detail (label,
 * location, remaining) once chosen. The metres field sits beside it and warns —
 * without blocking — when the quantity exceeds available stock.
 */
function ItemRowEditor({
  row,
  canRemove,
  canSetPrice,
  onSelect,
  onClear,
  onMetres,
  onPriceSet,
  onRemove,
}: {
  row: ItemRow
  canRemove: boolean
  canSetPrice: boolean
  onSelect: (item: InventoryItem) => void
  onClear: () => void
  onMetres: (value: string) => void
  onPriceSet: (price: number) => void
  onRemove: () => void
}) {
  const [query, setQuery] = useState('')
  const debounced = useDebouncedValue(query, 250)
  const [results, setResults] = useState<InventoryItem[]>([])
  const [loading, setLoading] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  // Inline price-setting (Brixon buyer price) — only with manage_pricing.
  const [priceEditing, setPriceEditing] = useState(false)
  const [priceInput, setPriceInput] = useState('')
  const [savingPrice, setSavingPrice] = useState(false)
  const [priceError, setPriceError] = useState<string | null>(null)
  const [priceSaved, setPriceSaved] = useState(false)

  const selectedArticleNo = row.selected?.article_no ?? null

  // Reset the price editor whenever the row's article changes (or clears).
  useEffect(() => {
    setPriceEditing(false)
    setPriceInput('')
    setPriceError(null)
    setPriceSaved(false)
  }, [selectedArticleNo])

  // Close the dropdown on any outside click.
  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  // Prefix-search inventory once the query settles, unless already locked.
  useEffect(() => {
    if (row.selected) return
    const q = debounced.trim()
    if (q === '') {
      setResults([])
      setLoading(false)
      setSearchError(null)
      return
    }
    let active = true
    setLoading(true)
    setSearchError(null)
    supabase
      .rpc('brixon_admin_search_inventory', { p_query: q })
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          console.error('brixon_admin_search_inventory failed', error)
          setSearchError('Couldn’t search inventory.')
          setResults([])
          setLoading(false)
          return
        }
        setResults((data ?? []) as InventoryItem[])
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [debounced, row.selected])

  const pick = (item: InventoryItem) => {
    onSelect(item)
    setQuery('')
    setResults([])
    setOpen(false)
  }

  const change = () => {
    onClear()
    setQuery('')
    setResults([])
    setOpen(true)
  }

  const startPrice = () => {
    setPriceEditing(true)
    setPriceError(null)
    setPriceSaved(false)
    setPriceInput(
      row.selected?.list_price != null ? String(row.selected.list_price) : '',
    )
  }

  const cancelPrice = () => {
    setPriceEditing(false)
    setPriceError(null)
  }

  const savePrice = async () => {
    if (savingPrice || !row.selected) return
    const trimmed = priceInput.trim()
    const price = Number(trimmed)
    if (trimmed === '' || !Number.isFinite(price) || price < 0) {
      setPriceError('Enter a valid price.')
      return
    }
    setSavingPrice(true)
    setPriceError(null)
    const { data, error } = await supabase.rpc('brixon_set_article_price', {
      p_article_no: row.selected.article_no,
      p_price: price,
    })
    if (error || !data) {
      // Leave the rest of the form untouched; just surface the price error.
      setPriceError(priceErrorMessage(error?.message ?? ''))
      setSavingPrice(false)
      return
    }
    const res = data as {
      article_no: string
      price: number
      manually_set: boolean
    }
    onPriceSet(res.price)
    setSavingPrice(false)
    setPriceEditing(false)
    setPriceSaved(true)
  }

  const metresNum = Number(row.metres)
  const over =
    row.selected != null &&
    Number.isFinite(metresNum) &&
    metresNum > row.selected.available_metres

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-[2fr_1fr_auto] items-start gap-3">
        {/* ARTICLE — search + dropdown, or the locked selection. */}
        <div ref={containerRef} className="relative">
          {row.selected ? (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-indigo/30 bg-indigo-wash px-3 py-2.5">
              <span className="min-w-0">
                <span className="block font-mono text-sm font-bold text-ink">
                  {row.selected.article_no}
                </span>
                <span className="block truncate font-grotesk text-[11px] text-thread">
                  {row.selected.item_name}
                  {row.selected.shade ? ` · ${row.selected.shade}` : ''}
                </span>
              </span>
              <button
                type="button"
                onClick={change}
                className="flex-shrink-0 font-mono text-[11px] uppercase tracking-widest text-indigo transition hover:underline"
              >
                Change
              </button>
            </div>
          ) : (
            <>
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-thread">
                <Search size={15} />
              </span>
              <input
                type="text"
                inputMode="numeric"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setOpen(true)
                }}
                onFocus={() => setOpen(true)}
                placeholder="Search article no."
                aria-label="Search article"
                className="w-full rounded-lg border border-selvedge bg-cloth py-2.5 pl-9 pr-3 font-mono text-sm text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
              />
              {open ? (
                <div className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-lg border border-selvedge bg-cloth shadow-lg">
                  {loading ? (
                    <div className="px-4 py-4 font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
                      Searching…
                    </div>
                  ) : searchError ? (
                    <div className="px-4 py-4 font-grotesk text-sm text-out">
                      {searchError}
                    </div>
                  ) : debounced.trim() === '' ? (
                    <div className="px-4 py-4 font-grotesk text-sm text-thread">
                      Type an article number to search.
                    </div>
                  ) : results.length === 0 ? (
                    <div className="px-4 py-4 font-grotesk text-sm text-thread">
                      No articles match.
                    </div>
                  ) : (
                    <div className="max-h-64 overflow-y-auto">
                      {results.map((item) => (
                        <button
                          key={item.article_no}
                          type="button"
                          onClick={() => pick(item)}
                          className="flex w-full items-center justify-between gap-3 border-b border-selvedge px-4 py-3 text-left transition last:border-b-0 hover:bg-indigo-wash"
                        >
                          <span className="min-w-0">
                            <span className="block font-mono text-sm font-bold text-ink">
                              {item.article_no}
                            </span>
                            <span className="block truncate font-grotesk text-[11px] text-thread">
                              {item.item_name}
                              {item.shade ? ` · ${item.shade}` : ''}
                            </span>
                          </span>
                          <span className="flex-shrink-0 font-mono text-[11px]">
                            {item.available_metres > 0 ? (
                              <span className="text-avail">
                                {metresLabel(item.available_metres)} m available
                              </span>
                            ) : (
                              <span className="uppercase tracking-widest text-out">
                                No stock
                              </span>
                            )}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </>
          )}
        </div>

        {/* METRES */}
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={row.metres}
          onChange={(e) => onMetres(e.target.value)}
          placeholder="0"
          aria-label="Metres"
          className="w-full rounded-lg border border-selvedge bg-cloth px-3 py-2.5 font-mono text-sm text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
        />

        {/* REMOVE */}
        <IconButton
          icon={<Trash2 size={16} />}
          ariaLabel="Remove row"
          variant="ghost"
          onClick={onRemove}
          disabled={!canRemove}
        />
      </div>

      {/* BUNDLE DETAIL — real labels + locations, correct for the admin desk. */}
      {row.selected ? (
        <div className="rounded-lg border border-selvedge bg-cloth px-3 py-2.5">
          {row.selected.bundles.length > 0 ? (
            <ul className="space-y-1">
              {row.selected.bundles.map((b, i) => (
                <li
                  key={`${b.bundle_label}-${i}`}
                  className="font-mono text-[11px] text-ink-soft"
                >
                  <span className="font-bold text-ink">{b.bundle_label}</span>
                  <span className="text-thread"> · {b.location} · </span>
                  {metresLabel(b.remaining)} m
                </li>
              ))}
            </ul>
          ) : (
            <p className="font-mono text-[11px] uppercase tracking-widest text-thread">
              No bundle detail
            </p>
          )}
          <div className="mt-2 flex items-center justify-between border-t border-selvedge pt-2 font-mono text-[11px]">
            <span
              className={
                row.selected.available_metres > 0 ? 'text-avail' : 'text-out'
              }
            >
              {row.selected.available_metres > 0
                ? `Total ${metresLabel(row.selected.available_metres)} m available`
                : 'No stock'}
            </span>
          </div>

          {/* PRICE — the Brixon buyer price; editable only with manage_pricing. */}
          <div className="mt-2 border-t border-selvedge pt-2">
            {priceEditing ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] text-thread">Rs.</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    value={priceInput}
                    onChange={(e) => setPriceInput(e.target.value)}
                    placeholder="0.00"
                    aria-label="Price per metre"
                    className="w-28 rounded-lg border border-selvedge bg-cloth px-3 py-1.5 font-mono text-sm text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
                  />
                  <span className="font-mono text-[11px] text-thread">/ m</span>
                  <button
                    type="button"
                    onClick={() => void savePrice()}
                    disabled={savingPrice}
                    className="rounded-lg border border-orange bg-orange-soft px-3 py-1.5 font-mono text-[11px] uppercase tracking-widest text-orange-deep transition hover:bg-orange hover:text-cloth disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {savingPrice ? 'Saving…' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={cancelPrice}
                    disabled={savingPrice}
                    className="font-mono text-[11px] uppercase tracking-widest text-thread transition hover:text-ink disabled:opacity-40"
                  >
                    Cancel
                  </button>
                </div>
                {priceError ? (
                  <p className="font-grotesk text-xs text-out">{priceError}</p>
                ) : null}
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                {row.selected.list_price != null ? (
                  <span className="text-thread">
                    List Rs. {rupees(row.selected.list_price)} / m
                  </span>
                ) : (
                  <span className="uppercase tracking-widest text-out">
                    No price set
                  </span>
                )}
                <span className="flex items-center gap-3">
                  {priceSaved ? (
                    <span className="uppercase tracking-widest text-avail">
                      Price updated
                    </span>
                  ) : null}
                  {canSetPrice ? (
                    <button
                      type="button"
                      onClick={startPrice}
                      className="uppercase tracking-widest text-indigo transition hover:underline"
                    >
                      {row.selected.list_price != null ? 'Edit' : 'Set price'}
                    </button>
                  ) : null}
                </span>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* OVER-QUANTITY — a soft warning; the admin may still place it. */}
      {over ? (
        <p className="rounded-lg border border-low/30 bg-low/5 px-3 py-2 font-grotesk text-xs text-low">
          More than the {metresLabel((row.selected as InventoryItem).available_metres)} m
          available. You can still place it.
        </p>
      ) : null}
    </div>
  )
}

// ---- SECTION HEADING -------------------------------------------------------

function SectionHeading({ step, title }: { step: string; title: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo font-mono text-[11px] text-cloth">
        {step}
      </span>
      <h2 className="font-fraunces text-lg text-ink">{title}</h2>
    </div>
  )
}

// ---- SUCCESS PANEL ---------------------------------------------------------

function OrderResultPanel({
  result,
  onAnother,
  onViewOrders,
}: {
  result: PlaceResult
  onAnother: () => void
  onViewOrders: () => void
}) {
  return (
    <div className="space-y-6">
      <header className="space-y-3">
        <div className="font-mono text-[11px] uppercase tracking-[0.25em] text-thread">
          Order placed
        </div>
        <div className="inline-flex items-center gap-2 rounded-lg border border-selvedge bg-cloth px-4 py-2">
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-thread">
            Ref
          </span>
          <span className="font-mono text-sm font-bold tracking-wide text-ink">
            {result.order_ref}
          </span>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-selvedge bg-cloth p-5">
          <div className="font-mono text-[11px] uppercase tracking-widest text-thread">
            Items ordered
          </div>
          <div className="mt-2 font-mono text-3xl text-ink">
            {result.item_count}
          </div>
        </div>
        <div className="rounded-xl border border-selvedge bg-cloth p-5">
          <div className="font-mono text-[11px] uppercase tracking-widest text-thread">
            Grand total
          </div>
          <div className="mt-2 font-mono text-3xl text-ink">
            Rs. {rupees(result.grand_total)}
          </div>
        </div>
      </div>

      {/* Resolved lines — the server-priced breakdown. */}
      <section className="space-y-3">
        <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
          Lines
        </h2>
        <div className="overflow-x-auto rounded-xl border border-selvedge bg-cloth">
          <table className="w-full min-w-[640px] border-collapse">
            <thead>
              <tr className="border-b border-selvedge font-mono text-[11px] uppercase tracking-widest text-thread">
                <th className="px-4 py-2.5 text-left font-normal">Article</th>
                <th className="px-4 py-2.5 text-left font-normal">Item</th>
                <th className="px-4 py-2.5 text-right font-normal">Metres</th>
                <th className="px-4 py-2.5 text-right font-normal">List rate</th>
                <th className="px-4 py-2.5 text-right font-normal">Disc.</th>
                <th className="px-4 py-2.5 text-right font-normal">Rate</th>
                <th className="px-4 py-2.5 text-right font-normal">Line total</th>
              </tr>
            </thead>
            <tbody>
              {result.lines.map((line, i) => {
                const discounted =
                  line.discount_pct != null && line.discount_pct > 0
                return (
                  <tr
                    key={`${line.article_no}-${i}`}
                    className="border-b border-selvedge last:border-b-0"
                  >
                    <td className="px-4 py-3 font-mono text-sm font-bold text-ink">
                      {line.article_no}
                    </td>
                    <td className="px-4 py-3 font-grotesk text-sm text-ink">
                      {line.item_name}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-sm text-ink">
                      {line.metres}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-sm text-thread">
                      {line.base_rate != null ? `Rs. ${rupees(line.base_rate)}` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-sm text-orange">
                      {discounted ? `${pctLabel(line.discount_pct as number)}%` : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-sm text-ink">
                      Rs. {rupees(line.rate)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-sm font-bold text-ink">
                      Rs. {rupees(line.line_total)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <PrimaryButton onClick={onAnother} icon={<Plus size={16} />}>
          Place another order
        </PrimaryButton>
        <GhostButton onClick={onViewOrders}>View all orders</GhostButton>
      </div>
    </div>
  )
}

// ---- ADD CLIENT MODAL ------------------------------------------------------

interface ClientForm {
  party_id: string
  party_name: string
  contact_person: string
  contact_email: string
  phone: string
  whatsapp_no: string
  city: string
  state: string
  gstin: string
  address: string
}

const EMPTY_CLIENT_FORM: ClientForm = {
  party_id: '',
  party_name: '',
  contact_person: '',
  contact_email: '',
  phone: '',
  whatsapp_no: '',
  city: '',
  state: '',
  gstin: '',
  address: '',
}

/**
 * Creates an FTO party + a brixon_buyers row (no app login) through
 * brixon_admin_create_client, then hands the new client back to be auto-selected.
 */
function AddClientModal({
  onClose,
  onCreated,
}: {
  onClose: () => void
  onCreated: (created: {
    buyer_id: string
    party_name: string | null
    party_ref: string | null
    contact_email: string | null
    status: string | null
  }) => void
}) {
  const [form, setForm] = useState<ClientForm>(EMPTY_CLIENT_FORM)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const set = (key: keyof ClientForm) => (value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }))

  const valid =
    form.party_id.trim() !== '' && form.party_name.trim() !== ''

  const save = async () => {
    if (saving || !valid) return
    setSaving(true)
    setSaveError(null)
    const { data, error } = await supabase.rpc('brixon_admin_create_client', {
      p_party_id: form.party_id.trim(),
      p_party_name: form.party_name.trim(),
      p_contact_email: form.contact_email.trim() || null,
      p_contact_person: form.contact_person.trim() || null,
      p_phone: form.phone.trim() || null,
      p_whatsapp_no: form.whatsapp_no.trim() || null,
      p_city: form.city.trim() || null,
      p_state: form.state.trim() || null,
      p_gstin: form.gstin.trim() || null,
      p_address: form.address.trim() || null,
    })
    if (error || !data) {
      setSaveError(createClientErrorMessage(error?.message ?? ''))
      setSaving(false)
      return
    }
    const res = data as {
      buyer_id: string
      fto_party_no: string | null
      party_name: string | null
      status: string | null
    }
    onCreated({
      buyer_id: res.buyer_id,
      party_name: res.party_name ?? form.party_name.trim(),
      party_ref: res.fto_party_no,
      contact_email: form.contact_email.trim() || null,
      status: res.status,
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label="Cancel"
        onClick={() => (saving ? undefined : onClose())}
        className="absolute inset-0 bg-ink/40"
      />
      <div className="relative z-10 flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-selvedge bg-paper shadow-xl sm:rounded-2xl">
        {/* HEADER */}
        <div className="flex items-center justify-between border-b border-selvedge px-5 py-4">
          <div>
            <h2 className="font-fraunces text-lg text-ink">Add new client</h2>
            <div className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              New FTO party
            </div>
          </div>
          <IconButton
            icon={<X size={18} />}
            ariaLabel="Cancel"
            variant="ghost"
            onClick={onClose}
            disabled={saving}
          />
        </div>

        {/* BODY */}
        <div className="space-y-4 overflow-y-auto px-5 py-5">
          <InputField
            label="Party ID *"
            value={form.party_id}
            onChange={set('party_id')}
            placeholder="FTO party code"
          />
          <InputField
            label="Party name *"
            value={form.party_name}
            onChange={set('party_name')}
            placeholder="Kapoor Textiles"
          />
          <InputField
            label="Contact person"
            value={form.contact_person}
            onChange={set('contact_person')}
            placeholder="Mr. Sharma"
          />
          <InputField
            label="Contact email"
            value={form.contact_email}
            onChange={set('contact_email')}
            type="email"
            placeholder="orders@example.com"
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <InputField
              label="Phone"
              value={form.phone}
              onChange={set('phone')}
              type="tel"
              placeholder="+91…"
            />
            <InputField
              label="WhatsApp"
              value={form.whatsapp_no}
              onChange={set('whatsapp_no')}
              type="tel"
              placeholder="+91…"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <InputField
              label="City"
              value={form.city}
              onChange={set('city')}
              placeholder="Surat"
            />
            <InputField
              label="State"
              value={form.state}
              onChange={set('state')}
              placeholder="Gujarat"
            />
          </div>
          <InputField
            label="GSTIN"
            value={form.gstin}
            onChange={set('gstin')}
            placeholder="24ABCDE1234F1Z5"
          />
          <InputField
            label="Address"
            value={form.address}
            onChange={set('address')}
            placeholder="Shop / street / area"
          />

          <p className="rounded-lg border border-selvedge bg-cloth px-3 py-2.5 font-grotesk text-xs text-thread">
            This client has no app login. They can be invited later from Buyers.
          </p>

          {saveError ? (
            <p className="rounded-lg border border-out/30 bg-out/5 px-3 py-2 font-grotesk text-sm text-out">
              {saveError}
            </p>
          ) : null}
        </div>

        {/* ACTIONS */}
        <div className="flex items-center gap-3 border-t border-selvedge px-5 py-4 [&>*]:flex-1 [&_button]:w-full">
          <GhostButton onClick={onClose} disabled={saving}>
            Cancel
          </GhostButton>
          <PrimaryButton onClick={() => void save()} disabled={!valid || saving}>
            {saving ? 'Adding…' : 'Add client'}
          </PrimaryButton>
        </div>
      </div>
    </div>
  )
}
