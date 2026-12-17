import { useEffect, useMemo, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Check, Mail, MessageCircle, Pencil, Phone, Trash2, X } from 'lucide-react'
import AdminShell from '../../../components/AdminShell'
import Avatar from '../../../components/Avatar'
import InputField from '../../../components/InputField'
import PrimaryButton from '../../../components/PrimaryButton'
import GhostButton from '../../../components/GhostButton'
import IconButton from '../../../components/IconButton'
import RequireAdmin from '../../../lib/require-admin'
import { RequirePermission } from '../../../lib/require-permission'
import { useAdminPermissions } from '../../../lib/admin-permissions'
import { supabase } from '../../../lib/supabase'
import { forceReset, listBuyers } from '../../../lib/admin-api'
import type { Buyer } from '../../../lib/admin-api'

export const Route = createFileRoute('/admin/buyers/')({
  component: AdminBuyersScreen,
})

function AdminBuyersScreen() {
  return (
    <RequireAdmin>
      <RequirePermission
        has={(p) => p.manage_buyers || p.edit_billing || p.manage_discounts}
        tab="buyers"
        title="Buyers"
      >
        <AdminBuyersView />
      </RequirePermission>
    </RequireAdmin>
  )
}

const STATUS_META: Record<string, { label: string; dot: string }> = {
  active: { label: 'Active', dot: 'bg-avail' },
  view_only: { label: 'View-only', dot: 'bg-low' },
  invited: { label: 'Invited', dot: 'bg-thread' },
  suspended: { label: 'Suspended', dot: 'bg-out' },
}

/** The access states an admin can set, with their button labels. */
const ACCESS_OPTIONS: { value: string; label: string }[] = [
  { value: 'active', label: 'Set Active' },
  { value: 'view_only', label: 'Set View-only' },
  { value: 'suspended', label: 'Set Suspended' },
]

/** Turn the buyer-management RPCs' coded errors into a readable line. */
function buyerMgmtErrorMessage(raw: string): string {
  if (raw.includes('not_admin')) {
    return 'You do not have permission to manage buyers.'
  }
  if (raw.includes('invalid_status')) {
    return 'That access status isn’t valid.'
  }
  if (raw.includes('buyer_not_found')) {
    return 'That buyer was not found.'
  }
  return 'Couldn’t update the buyer. Please try again.'
}

function BuyerStatusBadge({ status }: { status: string }) {
  const meta = STATUS_META[status] ?? { label: status, dot: 'bg-thread' }
  return (
    <span className="inline-flex items-center gap-1.5 font-grotesk text-xs text-ink-soft">
      <span className={`h-2 w-2 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  )
}

function AdminBuyersView() {
  const permissions = useAdminPermissions()
  const canManageBuyers = permissions.manage_buyers
  const canEditBilling = permissions.edit_billing
  const canManageDiscounts = permissions.manage_discounts
  const canManageCatalogue = permissions.manage_catalogue
  const canManageRm = permissions.manage_rm

  const [buyers, setBuyers] = useState<Buyer[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [editingBuyer, setEditingBuyer] = useState<Buyer | null>(null)
  const [discountBuyer, setDiscountBuyer] = useState<Buyer | null>(null)
  const [allowedBuyer, setAllowedBuyer] = useState<Buyer | null>(null)
  const [allowedCounts, setAllowedCounts] = useState<Record<string, number>>({})
  const [hiddenBuyer, setHiddenBuyer] = useState<Buyer | null>(null)
  const [editBuyerRecord, setEditBuyerRecord] = useState<Buyer | null>(null)

  // Best-effort allow-list counts (admin RLS read on brixon_buyer_allowed_brands)
  // so the action button can show "ALLOWED BRANDS · N". Never blocks the list.
  const loadAllowedCounts = async () => {
    const { data } = await supabase
      .from('brixon_buyer_allowed_brands')
      .select('buyer_id')
    const map: Record<string, number> = {}
    for (const row of (data ?? []) as { buyer_id: string }[]) {
      map[row.buyer_id] = (map[row.buyer_id] ?? 0) + 1
    }
    setAllowedCounts(map)
  }

  const refresh = async () => {
    setLoading(true)
    setError(null)
    try {
      const list = await listBuyers()
      setBuyers(list)
      // Best-effort enquiry counts (admin RLS read); never blocks the list.
      const { data } = await supabase
        .from('brixon_enquiries')
        .select('buyer_id')
      const map: Record<string, number> = {}
      for (const row of (data ?? []) as { buyer_id: string }[]) {
        map[row.buyer_id] = (map[row.buyer_id] ?? 0) + 1
      }
      setCounts(map)
      void loadAllowedCounts()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load buyers.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const runAction = async (
    buyer: Buyer,
    action: (id: string) => Promise<void>,
    successText: string,
  ) => {
    setBusyId(buyer.id)
    setNotice(null)
    try {
      await action(buyer.id)
      setNotice(successText)
      await refresh()
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Action failed.')
    } finally {
      setBusyId(null)
    }
  }

  // Set a buyer's access status via the RPC. Suspending confirms first, since
  // it blocks the buyer entirely.
  const setBuyerStatus = async (buyer: Buyer, nextStatus: string) => {
    if (busyId) return
    const name = buyer.party_name ?? 'This buyer'
    if (
      nextStatus === 'suspended' &&
      !window.confirm(
        'This will block the buyer’s access entirely. Continue?',
      )
    ) {
      return
    }
    setBusyId(buyer.id)
    setNotice(null)
    try {
      const { error: rpcError } = await supabase.rpc('brixon_set_buyer_status', {
        p_buyer_id: buyer.id,
        p_status: nextStatus,
      })
      if (rpcError) throw new Error(rpcError.message)
      const label =
        STATUS_META[nextStatus]?.label ?? nextStatus
      setNotice(`${name} set to ${label}.`)
      await refresh()
    } catch (err) {
      console.error('brixon_set_buyer_status failed', err)
      setNotice(
        buyerMgmtErrorMessage(err instanceof Error ? err.message : String(err)),
      )
    } finally {
      setBusyId(null)
    }
  }

  return (
    <AdminShell eyebrow="Brixon Admin" title="Buyers" activeTab="buyers">
      <div className="space-y-6">
        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          {/* BUYERS LIST */}
          <div className="space-y-3">
            <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              Buyers · {loading ? '—' : buyers.length}
            </h2>

            {notice ? (
              <p className="rounded-lg border border-selvedge bg-cloth px-3 py-2 font-grotesk text-sm text-ink-soft">
                {notice}
              </p>
            ) : null}

            {loading ? (
              <div className="py-16 text-center">
                <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
                  Loading…
                </p>
              </div>
            ) : error ? (
              <div className="py-16 text-center">
                <p className="font-grotesk text-sm text-out">{error}</p>
              </div>
            ) : buyers.length === 0 ? (
              <div className="py-16 text-center">
                <p className="font-grotesk text-sm text-thread">
                  No buyers yet.
                </p>
              </div>
            ) : (
              <div className="border-t border-selvedge [&>div:last-child]:border-b-0">
                {buyers.map((buyer) => {
                  const expanded = expandedId === buyer.id
                  const busy = busyId === buyer.id
                  const name = buyer.party_name ?? 'Unnamed party'
                  return (
                    <div
                      key={buyer.id}
                      className="border-b border-selvedge"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedId(expanded ? null : buyer.id)
                        }
                        className="flex w-full items-center gap-3 px-1 py-3.5 text-left transition hover:bg-indigo-wash"
                      >
                        <Avatar name={name} size="md" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-fraunces text-base text-ink">
                            {name}
                          </div>
                          <div className="font-mono text-xs text-thread">
                            PTY-{buyer.fto_party_no ?? '—'} ·{' '}
                            {counts[buyer.id] ?? 0}{' '}
                            {(counts[buyer.id] ?? 0) === 1
                              ? 'enquiry'
                              : 'enquiries'}
                          </div>
                        </div>
                        <BuyerStatusBadge status={buyer.status} />
                      </button>

                      {expanded ? (
                        <div className="space-y-3 border-t border-selvedge px-1 pb-4 pt-3">
                          {/* MANAGE — record + billing + discounts, each gated
                              by its own permission. */}
                          <div className="flex flex-wrap gap-2">
                            {canEditBilling && buyer.fto_party_no ? (
                              <ActionButton onClick={() => setEditingBuyer(buyer)}>
                                Edit billing
                              </ActionButton>
                            ) : null}
                            {canManageDiscounts && buyer.fto_party_no ? (
                              <ActionButton onClick={() => setDiscountBuyer(buyer)}>
                                Manage discounts
                              </ActionButton>
                            ) : null}
                            {canManageCatalogue ? (
                              <ActionButton onClick={() => setAllowedBuyer(buyer)}>
                                {(allowedCounts[buyer.id] ?? 0) > 0
                                  ? `Allowed brands · ${allowedCounts[buyer.id]}`
                                  : 'Allowed brands'}
                              </ActionButton>
                            ) : null}
                            {canManageCatalogue ? (
                              <ActionButton onClick={() => setHiddenBuyer(buyer)}>
                                Hidden articles
                              </ActionButton>
                            ) : null}
                            {canManageBuyers ? (
                              <ActionButton onClick={() => setEditBuyerRecord(buyer)}>
                                Edit buyer
                              </ActionButton>
                            ) : null}
                            {canManageBuyers ? (
                              <ActionButton
                                disabled={busy}
                                onClick={() =>
                                  void runAction(
                                    buyer,
                                    forceReset,
                                    `Password reset email sent to ${name}.`,
                                  )
                                }
                              >
                                Force reset
                              </ActionButton>
                            ) : null}
                          </div>

                          {/* ACCESS — set the buyer's access status (RPC) */}
                          {canManageBuyers ? (
                            <div className="space-y-1.5">
                              <div className="font-mono text-[10px] uppercase tracking-widest text-thread">
                                Access · currently {STATUS_META[buyer.status]?.label ?? buyer.status}
                              </div>
                              <div className="flex flex-wrap gap-2">
                                {ACCESS_OPTIONS.filter(
                                  (o) => o.value !== buyer.status,
                                ).map((o) => (
                                  <ActionButton
                                    key={o.value}
                                    disabled={busy}
                                    onClick={() =>
                                      void setBuyerStatus(buyer, o.value)
                                    }
                                  >
                                    {o.label}
                                  </ActionButton>
                                ))}
                              </div>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* RIGHT COLUMN — relationship manager, permission-gated */}
          <div className="space-y-6">
          {canManageRm ? <RelationshipManagerPanel /> : null}
          </div>
        </div>
      </div>

      {editingBuyer ? (
        <BillingEditModal
          buyer={editingBuyer}
          onClose={() => setEditingBuyer(null)}
          onSaved={(msg) => {
            setNotice(msg)
            setEditingBuyer(null)
            void refresh()
          }}
        />
      ) : null}

      {discountBuyer ? (
        <DiscountManagerModal
          buyer={discountBuyer}
          onClose={() => setDiscountBuyer(null)}
        />
      ) : null}

      {allowedBuyer ? (
        <AllowedBrandsModal
          buyer={allowedBuyer}
          onClose={() => {
            setAllowedBuyer(null)
            void loadAllowedCounts()
          }}
        />
      ) : null}

      {hiddenBuyer ? (
        <HiddenArticlesModal
          buyer={hiddenBuyer}
          onClose={() => setHiddenBuyer(null)}
        />
      ) : null}

      {editBuyerRecord ? (
        <BuyerEditModal
          buyer={editBuyerRecord}
          onClose={() => setEditBuyerRecord(null)}
          onSaved={(msg) => {
            setNotice(msg)
            setEditBuyerRecord(null)
            void refresh()
          }}
        />
      ) : null}
    </AdminShell>
  )
}

function ActionButton({
  children,
  onClick,
  disabled,
}: {
  children: string
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="rounded-lg border border-selvedge bg-paper px-3 py-1.5 font-mono text-xs uppercase tracking-widest text-ink-soft transition hover:bg-indigo-wash disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  )
}

/** Turn the RM RPC's coded errors into a readable line. */
function rmErrorMessage(raw: string): string {
  if (raw.includes('not_admin')) {
    return 'You do not have permission to edit the relationship manager.'
  }
  return 'Couldn’t save the relationship manager. Please try again.'
}

/**
 * The single global relationship manager buyers see across the app. Pre-fills
 * from brixon_get_relationship_manager and saves via
 * brixon_set_relationship_manager (admin-only, enforced by the RPC).
 */
function RelationshipManagerPanel() {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savedMsg, setSavedMsg] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    supabase.rpc('brixon_get_relationship_manager').then(({ data }) => {
      if (!active) return
      const row = (data ?? null) as {
        name: string | null
        phone: string | null
        whatsapp: string | null
      } | null
      if (row) {
        setName(row.name ?? '')
        setPhone(row.phone ?? '')
        setWhatsapp(row.whatsapp ?? '')
      }
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [])

  const save = async () => {
    if (saving) return
    setSaving(true)
    setError(null)
    setSavedMsg(null)
    const { data, error: rpcError } = await supabase.rpc(
      'brixon_set_relationship_manager',
      {
        p_name: name.trim() || null,
        p_phone: phone.trim() || null,
        p_whatsapp: whatsapp.trim() || null,
      },
    )
    if (rpcError || !data) {
      setError(rmErrorMessage(rpcError?.message ?? ''))
      setSaving(false)
      return
    }
    const row = data as {
      name: string | null
      phone: string | null
      whatsapp: string | null
    }
    setName(row.name ?? '')
    setPhone(row.phone ?? '')
    setWhatsapp(row.whatsapp ?? '')
    setSavedMsg('Relationship manager saved.')
    setSaving(false)
  }

  return (
    <div className="space-y-4 rounded-xl border border-selvedge bg-cloth p-5">
      <div className="space-y-1">
        <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
          Relationship manager
        </h2>
        <p className="font-grotesk text-sm text-ink-soft">
          Shown to every buyer across the app. Leave a field blank to hide it.
        </p>
      </div>

      {loading ? (
        <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
          Loading…
        </p>
      ) : (
        <>
          <div className="space-y-3">
            <InputField
              label="Name"
              value={name}
              onChange={setName}
              placeholder="Rahul Mehta"
            />
            <InputField
              label="Phone"
              type="tel"
              value={phone}
              onChange={setPhone}
              placeholder="+91 98100 12345"
              leadingIcon={<Phone size={18} />}
            />
            <InputField
              label="WhatsApp"
              type="tel"
              value={whatsapp}
              onChange={setWhatsapp}
              placeholder="+91 98100 12345"
              leadingIcon={<MessageCircle size={18} />}
            />
          </div>

          {error ? (
            <p className="font-grotesk text-sm text-out">{error}</p>
          ) : null}
          {savedMsg ? (
            <p className="font-grotesk text-sm text-avail">{savedMsg}</p>
          ) : null}

          <div className="[&>button]:w-full">
            <PrimaryButton onClick={() => void save()} disabled={saving}>
              {saving ? 'Saving…' : 'Save relationship manager'}
            </PrimaryButton>
          </div>
        </>
      )}
    </div>
  )
}

// The editable party-billing fields, kept as plain strings so blanks round-trip
// as '' (the RPC converts '' -> null).
interface BillingForm {
  party_name: string
  contact_person: string
  phone: string
  whatsapp_no: string
  email: string
  address: string
  city: string
  state: string
  location: string
  gstin: string
  gst_no: string
}

const EMPTY_BILLING: BillingForm = {
  party_name: '',
  contact_person: '',
  phone: '',
  whatsapp_no: '',
  email: '',
  address: '',
  city: '',
  state: '',
  location: '',
  gstin: '',
  gst_no: '',
}

/** Map a parties row (or the RPC snapshot) into the form; nulls become ''. */
function toBillingForm(row: Record<string, unknown> | null | undefined): BillingForm {
  const s = (v: unknown) => (typeof v === 'string' ? v : '')
  return {
    party_name: s(row?.party_name),
    contact_person: s(row?.contact_person),
    phone: s(row?.phone),
    whatsapp_no: s(row?.whatsapp_no),
    email: s(row?.email),
    address: s(row?.address),
    city: s(row?.city),
    state: s(row?.state),
    location: s(row?.location),
    gstin: s(row?.gstin),
    gst_no: s(row?.gst_no),
  }
}

/** Turn the RPC's coded errors into a readable line for the desk. */
function billingErrorMessage(raw: string): string {
  if (raw.includes('not_admin')) {
    return 'You do not have permission to edit billing.'
  }
  if (raw.includes('not_a_buyer_party')) {
    return 'This party is not a buyer party and can’t be edited here.'
  }
  if (raw.includes('party_not_found')) {
    return 'That party was not found.'
  }
  return 'Couldn’t save billing. Please try again.'
}

/**
 * A modal for editing a buyer party's billing. Pre-fills from the parties table
 * (keyed by the buyer's fto_party_no), saves through admin_update_party_billing,
 * and reflects the returned snapshot before closing.
 */
function BillingEditModal({
  buyer,
  onClose,
  onSaved,
}: {
  buyer: Buyer
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const partyId = buyer.fto_party_no ?? ''

  const [form, setForm] = useState<BillingForm>(EMPTY_BILLING)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    setLoadError(null)
    void supabase
      .from('parties')
      .select(
        'party_name, contact_person, phone, whatsapp_no, email, address, city, state, location, gstin, gst_no',
      )
      .eq('party_id', partyId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          // A pre-fill failure must not block saving — surface it as a note
          // and still let the desk enter + save values.
          console.error('billing pre-fill failed', error)
          setLoadError('Couldn’t load current billing — you can still enter and save values.')
          setLoading(false)
          return
        }
        setForm(toBillingForm(data as Record<string, unknown> | null))
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [partyId])

  const set = (key: keyof BillingForm) => (value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }))

  const save = async () => {
    if (saving) return
    setSaving(true)
    setSaveError(null)
    try {
      const { data, error } = await supabase.rpc('admin_update_party_billing', {
        p_party_id: partyId,
        p_party_name: form.party_name,
        p_contact_person: form.contact_person,
        p_phone: form.phone,
        p_whatsapp_no: form.whatsapp_no,
        p_email: form.email,
        p_address: form.address,
        p_city: form.city,
        p_state: form.state,
        p_location: form.location,
        p_gstin: form.gstin,
        p_gst_no: form.gst_no,
      })
      if (error) throw new Error(error.message)
      // Reflect the saved snapshot, then close.
      if (data) setForm(toBillingForm(data as Record<string, unknown>))
      setSaving(false)
      onSaved(`Billing updated for ${buyer.party_name ?? partyId}.`)
    } catch (err) {
      // Never swallow it — log the real error and show a readable message.
      console.error('admin_update_party_billing failed', err)
      const raw = err instanceof Error ? err.message : String(err)
      setSaveError(billingErrorMessage(raw))
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label="Cancel"
        onClick={() => (saving ? undefined : onClose())}
        className="absolute inset-0 bg-ink/40"
      />
      <div className="relative z-10 flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-selvedge bg-paper shadow-xl sm:rounded-2xl">
        {/* HEADER */}
        <div className="flex items-center justify-between border-b border-selvedge px-5 py-4">
          <div>
            <h2 className="font-fraunces text-lg text-ink">Edit billing</h2>
            <div className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              Party {partyId || '—'}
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
        <div className="space-y-5 overflow-y-auto px-5 py-5">
          {loading ? (
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              Loading…
            </p>
          ) : (
            <>
              {loadError ? (
                <p className="font-grotesk text-sm text-thread">{loadError}</p>
              ) : null}
              {/* BILLING */}
              <section className="space-y-3">
                <div className="font-mono text-[11px] uppercase tracking-widest text-thread">
                  Billing
                </div>
                <InputField
                  label="Party name"
                  value={form.party_name}
                  onChange={set('party_name')}
                  placeholder="Kapoor Textiles"
                />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <InputField
                    label="GSTIN"
                    value={form.gstin}
                    onChange={set('gstin')}
                    placeholder="07AAAC…1Z5"
                  />
                  <InputField
                    label="GST no."
                    value={form.gst_no}
                    onChange={set('gst_no')}
                  />
                </div>
                <label className="block space-y-1.5">
                  <span className="block font-grotesk text-sm text-ink-soft">
                    Address
                  </span>
                  <textarea
                    value={form.address}
                    onChange={(e) => set('address')(e.target.value)}
                    rows={2}
                    placeholder="Street, area…"
                    className="w-full resize-none rounded-lg border border-selvedge bg-cloth p-3 font-grotesk text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
                  />
                </label>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <InputField
                    label="City"
                    value={form.city}
                    onChange={set('city')}
                  />
                  <InputField
                    label="State"
                    value={form.state}
                    onChange={set('state')}
                  />
                </div>
                <InputField
                  label="Location"
                  value={form.location}
                  onChange={set('location')}
                />
              </section>

              {/* CONTACT */}
              <section className="space-y-3 border-t border-selvedge pt-4">
                <div className="font-mono text-[11px] uppercase tracking-widest text-thread">
                  Contact
                </div>
                <InputField
                  label="Contact person"
                  value={form.contact_person}
                  onChange={set('contact_person')}
                />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <InputField
                    label="Phone"
                    value={form.phone}
                    onChange={set('phone')}
                  />
                  <InputField
                    label="WhatsApp"
                    value={form.whatsapp_no}
                    onChange={set('whatsapp_no')}
                  />
                </div>
                <InputField
                  label="Email"
                  type="email"
                  value={form.email}
                  onChange={set('email')}
                  placeholder="billing@house.com"
                />
              </section>

              {saveError ? (
                <p className="font-grotesk text-sm text-out">{saveError}</p>
              ) : null}
            </>
          )}
        </div>

        {/* ACTIONS */}
        <div className="flex items-center gap-3 border-t border-selvedge px-5 py-4 [&>*]:flex-1 [&_button]:w-full">
          <GhostButton onClick={onClose} disabled={saving}>
            Cancel
          </GhostButton>
          <PrimaryButton
            onClick={() => void save()}
            disabled={saving || loading}
          >
            {saving ? 'Saving…' : 'Save billing'}
          </PrimaryButton>
        </div>
      </div>
    </div>
  )
}

// ---- DISCOUNT MANAGEMENT ---------------------------------------------------

type DiscountType = 'total_order' | 'article_specific'

/** A discount row as returned by brixon_list_party_discounts. */
interface DiscountRow {
  id: string
  party_id: string
  discount_type: DiscountType
  article_no: string | null
  discount_percent: number | null
  fixed_price: number | null
  effective_from: string | null
  effective_to: string | null
}

/** The add/edit form — plain strings so blanks round-trip cleanly to null. */
interface DiscountForm {
  id: string | null // null = a new discount; else editing that row
  discount_type: DiscountType
  article_no: string
  value_mode: 'percent' | 'fixed' // article discounts pick one; party-wide is always percent
  discount_percent: string
  fixed_price: string
  effective_from: string
  effective_to: string
}

const EMPTY_DISCOUNT_FORM: DiscountForm = {
  id: null,
  discount_type: 'total_order',
  article_no: '',
  value_mode: 'percent',
  discount_percent: '',
  fixed_price: '',
  effective_from: '',
  effective_to: '',
}

/** "6,250" — grouped rupees; whole amounts drop the decimals. */
function discountRupees(value: number): string {
  return value.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  })
}

const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]

/** "2026-07-01" → "1 Jul 2026"; parsed by parts to avoid timezone drift. */
function formatDiscountDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return iso
  return `${d} ${MONTHS[m - 1] ?? '?'} ${y}`
}

/** A human window: "Always" / "from …" / "until …" / "from … until …". */
function discountWindowLabel(from: string | null, to: string | null): string {
  if (!from && !to) return 'Always'
  if (from && to) return `from ${formatDiscountDate(from)} until ${formatDiscountDate(to)}`
  if (from) return `from ${formatDiscountDate(from)}`
  return `until ${formatDiscountDate(to!)}`
}

/** Turn the RPC's coded errors into a readable line for the desk. */
function discountErrorMessage(raw: string): string {
  if (raw.includes('not_admin')) {
    return 'You do not have permission to manage discounts.'
  }
  if (raw.includes('invalid_discount_type')) {
    return 'Choose a valid discount type.'
  }
  if (raw.includes('not_a_buyer_party')) {
    return 'This party is not a buyer party.'
  }
  if (raw.includes('article_required')) {
    return 'Article number is required.'
  }
  if (raw.includes('percent_required')) {
    return 'Enter a discount percent.'
  }
  if (raw.includes('invalid_percent')) {
    return 'Enter a percent between 0 and 100.'
  }
  if (raw.includes('invalid_fixed_price')) {
    return 'Enter a valid fixed price.'
  }
  if (raw.includes('discount_value_required')) {
    return 'Enter a discount value.'
  }
  if (raw.includes('invalid_date_range')) {
    return 'The “from” date must be on or before the “until” date.'
  }
  if (raw.includes('discount_not_found')) {
    return 'That discount was not found — it may have been deleted.'
  }
  return 'Couldn’t save the discount. Please try again.'
}

/** A two-option segmented control matching the admin palette. */
function Segmented<T extends string>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
  disabled?: boolean
}) {
  return (
    <div className="flex gap-2">
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            disabled={disabled}
            onClick={() => onChange(o.value)}
            className={`flex-1 rounded-lg border px-3 py-2 text-center font-mono text-[11px] uppercase tracking-widest transition disabled:cursor-not-allowed disabled:opacity-40 ${
              active
                ? 'border-indigo bg-indigo-wash text-ink'
                : 'border-selvedge bg-paper text-ink-soft hover:bg-indigo-wash'
            }`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** A labelled input with optional Rs./% affordance; mono for the value. */
function DiscountInput({
  label,
  value,
  onChange,
  prefix,
  suffix,
  placeholder,
  type = 'text',
}: {
  label: string
  value: string
  onChange: (value: string) => void
  prefix?: string
  suffix?: string
  placeholder?: string
  type?: string
}) {
  return (
    <label className="block space-y-1.5">
      <span className="block font-grotesk text-sm text-ink-soft">{label}</span>
      <span className="relative flex items-center">
        {prefix ? (
          <span className="pointer-events-none absolute left-3 font-mono text-sm text-thread">
            {prefix}
          </span>
        ) : null}
        <input
          type={type}
          inputMode={type === 'text' && (prefix || suffix) ? 'decimal' : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={`w-full rounded-lg border border-selvedge bg-cloth py-3 font-mono text-sm text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30 ${
            prefix ? 'pl-10' : 'pl-3'
          } ${suffix ? 'pr-10' : 'pr-3'}`}
        />
        {suffix ? (
          <span className="pointer-events-none absolute right-3 font-mono text-sm text-thread">
            {suffix}
          </span>
        ) : null}
      </span>
    </label>
  )
}

/**
 * Per-buyer discount manager. Lists the party's current discounts and offers an
 * add/edit form; both call the brixon_*_party_discount RPCs (which enforce
 * is_admin). Keyed by the buyer's fto_party_no, mirroring the billing editor.
 */
function DiscountManagerModal({
  buyer,
  onClose,
}: {
  buyer: Buyer
  onClose: () => void
}) {
  const partyId = buyer.fto_party_no ?? ''

  const [rows, setRows] = useState<DiscountRow[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [form, setForm] = useState<DiscountForm>(EMPTY_DISCOUNT_FORM)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedMsg, setSavedMsg] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const loadDiscounts = async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const { data, error } = await supabase.rpc('brixon_list_party_discounts', {
        p_party_id: partyId,
      })
      if (error) throw new Error(error.message)
      setRows((data ?? []) as DiscountRow[])
    } catch (err) {
      console.error('brixon_list_party_discounts failed', err)
      setLoadError('Couldn’t load discounts. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadDiscounts()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partyId])

  const setField = <K extends keyof DiscountForm>(
    key: K,
    value: DiscountForm[K],
  ) => setForm((prev) => ({ ...prev, [key]: value }))

  const resetForm = () => {
    setForm(EMPTY_DISCOUNT_FORM)
    setSaveError(null)
  }

  const startEdit = (row: DiscountRow) => {
    setForm({
      id: row.id,
      discount_type: row.discount_type,
      article_no: row.article_no ?? '',
      value_mode: row.fixed_price != null ? 'fixed' : 'percent',
      discount_percent:
        row.discount_percent != null ? String(row.discount_percent) : '',
      fixed_price: row.fixed_price != null ? String(row.fixed_price) : '',
      effective_from: row.effective_from ? row.effective_from.slice(0, 10) : '',
      effective_to: row.effective_to ? row.effective_to.slice(0, 10) : '',
    })
    setSaveError(null)
    setSavedMsg(null)
  }

  // '' -> null; otherwise the parsed number (invalid stays null and lets the
  // RPC raise the precise 'percent_required'/'invalid_*' error).
  const numOrNull = (raw: string): number | null => {
    const t = raw.trim()
    if (t === '') return null
    const n = Number(t)
    return Number.isFinite(n) ? n : null
  }

  const save = async () => {
    if (saving) return
    setSaving(true)
    setSaveError(null)
    setSavedMsg(null)

    const isArticle = form.discount_type === 'article_specific'
    const useFixed = isArticle && form.value_mode === 'fixed'

    try {
      const { error } = await supabase.rpc('brixon_upsert_party_discount', {
        p_id: form.id,
        p_party_id: partyId,
        p_discount_type: form.discount_type,
        p_article_no: isArticle ? form.article_no.trim() || null : null,
        p_discount_percent: useFixed ? null : numOrNull(form.discount_percent),
        p_fixed_price: useFixed ? numOrNull(form.fixed_price) : null,
        p_effective_from: form.effective_from.trim() || null,
        p_effective_to: form.effective_to.trim() || null,
      })
      if (error) throw new Error(error.message)
      const wasEdit = form.id != null
      resetForm()
      setSavedMsg(wasEdit ? 'Discount updated.' : 'Discount added.')
      await loadDiscounts()
    } catch (err) {
      console.error('brixon_upsert_party_discount failed', err)
      const raw = err instanceof Error ? err.message : String(err)
      setSaveError(discountErrorMessage(raw))
    } finally {
      setSaving(false)
    }
  }

  const remove = async (row: DiscountRow) => {
    if (deletingId) return
    const ok = window.confirm(
      'Delete this discount? This can’t be undone.',
    )
    if (!ok) return
    setDeletingId(row.id)
    setSaveError(null)
    setSavedMsg(null)
    try {
      const { error } = await supabase.rpc('brixon_delete_party_discount', {
        p_id: row.id,
      })
      if (error) throw new Error(error.message)
      if (form.id === row.id) resetForm() // editing the row we just deleted
      setSavedMsg('Discount deleted.')
      await loadDiscounts()
    } catch (err) {
      console.error('brixon_delete_party_discount failed', err)
      const raw = err instanceof Error ? err.message : String(err)
      setSaveError(discountErrorMessage(raw))
    } finally {
      setDeletingId(null)
    }
  }

  const isArticle = form.discount_type === 'article_specific'
  const useFixed = isArticle && form.value_mode === 'fixed'
  const busy = saving || deletingId != null

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label="Close"
        onClick={() => (busy ? undefined : onClose())}
        className="absolute inset-0 bg-ink/40"
      />
      <div className="relative z-10 flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-selvedge bg-paper shadow-xl sm:rounded-2xl">
        {/* HEADER */}
        <div className="flex items-center justify-between border-b border-selvedge px-5 py-4">
          <div>
            <h2 className="font-fraunces text-lg text-ink">Manage discounts</h2>
            <div className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              {buyer.party_name ?? 'Party'} · {partyId || '—'}
            </div>
          </div>
          <IconButton
            icon={<X size={18} />}
            ariaLabel="Close"
            variant="ghost"
            onClick={onClose}
            disabled={busy}
          />
        </div>

        {/* BODY */}
        <div className="space-y-6 overflow-y-auto px-5 py-5">
          <p className="rounded-lg border border-selvedge bg-cloth px-3 py-2 font-grotesk text-xs leading-relaxed text-ink-soft">
            Article discounts override party-wide discounts. Discounts apply to
            orders automatically.
          </p>

          {/* CURRENT DISCOUNTS */}
          <section className="space-y-3">
            <div className="font-mono text-[11px] uppercase tracking-widest text-thread">
              Current discounts · {loading ? '—' : rows.length}
            </div>

            {loading ? (
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
                Loading…
              </p>
            ) : loadError ? (
              <p className="font-grotesk text-sm text-out">{loadError}</p>
            ) : rows.length === 0 ? (
              <p className="font-grotesk text-sm text-thread">
                No discounts yet for this party.
              </p>
            ) : (
              <div className="border-t border-selvedge [&>div:last-child]:border-b-0">
                {rows.map((row) => {
                  const editing = form.id === row.id
                  return (
                    <div
                      key={row.id}
                      className={`flex items-start justify-between gap-3 border-b border-selvedge py-3 ${
                        editing ? 'bg-indigo-wash/50' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[10px] uppercase tracking-widest text-thread">
                            {row.discount_type === 'total_order'
                              ? 'Party-wide'
                              : 'Article'}
                          </span>
                          {row.discount_type === 'article_specific' &&
                          row.article_no ? (
                            <span className="font-mono text-xs text-ink">
                              Art {row.article_no}
                            </span>
                          ) : null}
                        </div>
                        <div className="font-mono text-sm font-bold text-ink">
                          {row.fixed_price != null
                            ? `Rs. ${discountRupees(row.fixed_price)} fixed`
                            : `${row.discount_percent ?? 0}% off`}
                        </div>
                        <div className="font-grotesk text-xs text-thread">
                          {discountWindowLabel(
                            row.effective_from,
                            row.effective_to,
                          )}
                        </div>
                      </div>
                      <div className="flex flex-shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEdit(row)}
                          disabled={busy}
                          aria-label="Edit discount"
                          className="relative rounded-lg border border-selvedge bg-paper p-2 text-ink-soft transition before:absolute before:-inset-2 before:content-[''] hover:bg-indigo-wash disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void remove(row)}
                          disabled={busy}
                          aria-label="Delete discount"
                          className="relative rounded-lg border border-selvedge bg-paper p-2 text-out transition before:absolute before:-inset-2 before:content-[''] hover:bg-out/10 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          {/* ADD / EDIT FORM */}
          <section className="space-y-4 border-t border-selvedge pt-5">
            <div className="flex items-center justify-between">
              <div className="font-mono text-[11px] uppercase tracking-widest text-thread">
                {form.id ? 'Edit discount' : 'Add discount'}
              </div>
              {form.id ? (
                <button
                  type="button"
                  onClick={resetForm}
                  disabled={saving}
                  className="font-mono text-[10px] uppercase tracking-widest text-thread transition hover:text-indigo disabled:opacity-40"
                >
                  Cancel edit
                </button>
              ) : null}
            </div>

            {/* TYPE */}
            <div className="space-y-1.5">
              <span className="block font-grotesk text-sm text-ink-soft">
                Discount type
              </span>
              <Segmented<DiscountType>
                value={form.discount_type}
                onChange={(v) => setField('discount_type', v)}
                disabled={saving}
                options={[
                  { value: 'total_order', label: 'Party-wide (% off all)' },
                  { value: 'article_specific', label: 'Specific article' },
                ]}
              />
            </div>

            {/* ARTICLE-SPECIFIC: article no + percent/fixed choice */}
            {isArticle ? (
              <>
                <DiscountInput
                  label="Article number"
                  value={form.article_no}
                  onChange={(v) => setField('article_no', v)}
                  placeholder="e.g. 10432"
                />
                <div className="space-y-1.5">
                  <span className="block font-grotesk text-sm text-ink-soft">
                    Discount value
                  </span>
                  <Segmented<'percent' | 'fixed'>
                    value={form.value_mode}
                    onChange={(v) => setField('value_mode', v)}
                    disabled={saving}
                    options={[
                      { value: 'percent', label: 'Percent off' },
                      { value: 'fixed', label: 'Fixed price' },
                    ]}
                  />
                </div>
                {useFixed ? (
                  <DiscountInput
                    label="Fixed price per metre"
                    value={form.fixed_price}
                    onChange={(v) => setField('fixed_price', v)}
                    prefix="Rs."
                    placeholder="200"
                  />
                ) : (
                  <DiscountInput
                    label="Percent off"
                    value={form.discount_percent}
                    onChange={(v) => setField('discount_percent', v)}
                    suffix="%"
                    placeholder="20"
                  />
                )}
              </>
            ) : (
              // PARTY-WIDE: percent only
              <DiscountInput
                label="Percent off (all articles)"
                value={form.discount_percent}
                onChange={(v) => setField('discount_percent', v)}
                suffix="%"
                placeholder="10"
              />
            )}

            {/* EFFECTIVE WINDOW — both optional; blank = unbounded */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <DiscountInput
                label="Effective from"
                type="date"
                value={form.effective_from}
                onChange={(v) => setField('effective_from', v)}
              />
              <DiscountInput
                label="Effective to"
                type="date"
                value={form.effective_to}
                onChange={(v) => setField('effective_to', v)}
              />
            </div>

            {saveError ? (
              <p className="font-grotesk text-sm text-out">{saveError}</p>
            ) : null}
            {savedMsg && !saveError ? (
              <p className="font-grotesk text-sm text-avail">{savedMsg}</p>
            ) : null}

            <div className="[&>button]:w-full">
              <PrimaryButton onClick={() => void save()} disabled={saving}>
                {saving
                  ? 'Saving…'
                  : form.id
                    ? 'Save changes'
                    : 'Add discount'}
              </PrimaryButton>
            </div>
          </section>
        </div>

        {/* ACTIONS */}
        <div className="border-t border-selvedge px-5 py-4 [&_button]:w-full">
          <GhostButton onClick={onClose} disabled={busy}>
            Done
          </GhostButton>
        </div>
      </div>
    </div>
  )
}

// ---- HIDDEN ARTICLES -------------------------------------------------------

type HiddenRuleType = 'article' | 'range' | 'item' | 'brand'

/** A hidden-article rule as returned by brixon_list_buyer_hidden_rules. */
interface HiddenRule {
  id: string
  rule_type: HiddenRuleType
  article_no: string | null
  range_start: number | null
  range_end: number | null
  match_value: string | null
}

/** Article facets used to populate the Item / Brand selectors. */
interface ArticleFacets {
  items: string[]
  brands: string[]
}

/** The add form — plain strings so blanks round-trip cleanly to null. */
interface HiddenForm {
  rule_type: HiddenRuleType
  article_no: string
  range_start: string
  range_end: string
  match_value: string
}

const EMPTY_HIDDEN_FORM: HiddenForm = {
  rule_type: 'article',
  article_no: '',
  range_start: '',
  range_end: '',
  match_value: '',
}

/** A readable one-line label for a rule, by type. */
function hiddenRuleLabel(rule: HiddenRule): string {
  switch (rule.rule_type) {
    case 'article':
      return `Article ${rule.article_no ?? '—'}`
    case 'range':
      return `Range ${rule.range_start ?? '—'}–${rule.range_end ?? '—'}`
    case 'item':
      return `Item · ${rule.match_value ?? '—'}`
    case 'brand':
      return `Brand · ${rule.match_value ?? '—'}`
    default:
      return rule.rule_type
  }
}

/** Turn the hidden-rule RPCs' coded errors into a readable line for the desk. */
function hiddenRuleErrorMessage(raw: string): string {
  if (raw.includes('not_admin')) {
    return 'You do not have permission to manage hidden articles.'
  }
  if (raw.includes('article_required')) {
    return 'Enter an article number.'
  }
  if (raw.includes('range_required')) {
    return 'Enter both a start and an end for the range.'
  }
  if (raw.includes('invalid_range')) {
    return 'The start must be on or before the end.'
  }
  if (raw.includes('match_value_required')) {
    return 'Choose a value to hide.'
  }
  if (raw.includes('buyer_not_found')) {
    return 'That buyer was not found.'
  }
  return 'Couldn’t add the rule. Please try again.'
}

/**
 * Per-buyer hidden-article manager. Lists the buyer's current hide rules and
 * offers an add form; both call the brixon_*_buyer_hidden_rule RPCs (which
 * enforce is_admin). Keyed by the buyer's id (uuid), not the FTO party link.
 */
function HiddenArticlesModal({
  buyer,
  onClose,
}: {
  buyer: Buyer
  onClose: () => void
}) {
  const [rules, setRules] = useState<HiddenRule[]>([])
  const [facets, setFacets] = useState<ArticleFacets>({ items: [], brands: [] })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [form, setForm] = useState<HiddenForm>(EMPTY_HIDDEN_FORM)
  const [adding, setAdding] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)
  const [savedMsg, setSavedMsg] = useState<string | null>(null)
  const [removingId, setRemovingId] = useState<string | null>(null)

  const loadRules = async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const { data, error } = await supabase.rpc(
        'brixon_list_buyer_hidden_rules',
        { p_buyer_id: buyer.id },
      )
      if (error) throw new Error(error.message)
      setRules((data ?? []) as HiddenRule[])
    } catch (err) {
      console.error('brixon_list_buyer_hidden_rules failed', err)
      setLoadError('Couldn’t load hidden-article rules. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadRules()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buyer.id])

  // Facets drive the Item / Brand selectors; fetched once per open.
  useEffect(() => {
    let active = true
    supabase.rpc('brixon_list_article_facets').then(({ data }) => {
      if (!active) return
      const row = (data ?? {}) as Partial<ArticleFacets>
      setFacets({
        items: Array.isArray(row.items) ? row.items : [],
        brands: Array.isArray(row.brands) ? row.brands : [],
      })
    })
    return () => {
      active = false
    }
  }, [])

  const setField = <K extends keyof HiddenForm>(
    key: K,
    value: HiddenForm[K],
  ) => setForm((prev) => ({ ...prev, [key]: value }))

  // Switching rule type clears the value fields so a stale entry can't leak.
  const setType = (rule_type: HiddenRuleType) => {
    setForm({ ...EMPTY_HIDDEN_FORM, rule_type })
    setAddError(null)
  }

  // '' -> null; otherwise the parsed number (invalid stays null and lets the
  // RPC raise the precise 'range_required'/'invalid_range' error).
  const numOrNull = (raw: string): number | null => {
    const t = raw.trim()
    if (t === '') return null
    const n = Number(t)
    return Number.isFinite(n) ? n : null
  }

  const add = async () => {
    if (adding) return
    setAdding(true)
    setAddError(null)
    setSavedMsg(null)
    const t = form.rule_type
    try {
      const { error } = await supabase.rpc('brixon_add_buyer_hidden_rule', {
        p_buyer_id: buyer.id,
        p_rule_type: t,
        p_article_no: t === 'article' ? form.article_no.trim() || null : null,
        p_range_start: t === 'range' ? numOrNull(form.range_start) : null,
        p_range_end: t === 'range' ? numOrNull(form.range_end) : null,
        p_match_value:
          t === 'item' || t === 'brand' ? form.match_value || null : null,
      })
      if (error) throw new Error(error.message)
      setForm({ ...EMPTY_HIDDEN_FORM, rule_type: t })
      setSavedMsg('Rule added.')
      await loadRules()
    } catch (err) {
      console.error('brixon_add_buyer_hidden_rule failed', err)
      const raw = err instanceof Error ? err.message : String(err)
      setAddError(hiddenRuleErrorMessage(raw))
    } finally {
      setAdding(false)
    }
  }

  const remove = async (rule: HiddenRule) => {
    if (removingId) return
    const ok = window.confirm('Remove this hidden-article rule?')
    if (!ok) return
    setRemovingId(rule.id)
    setAddError(null)
    setSavedMsg(null)
    try {
      const { error } = await supabase.rpc('brixon_remove_buyer_hidden_rule', {
        p_id: rule.id,
      })
      if (error) throw new Error(error.message)
      setSavedMsg('Rule removed.')
      await loadRules()
    } catch (err) {
      console.error('brixon_remove_buyer_hidden_rule failed', err)
      const raw = err instanceof Error ? err.message : String(err)
      setAddError(hiddenRuleErrorMessage(raw))
    } finally {
      setRemovingId(null)
    }
  }

  const type = form.rule_type
  const busy = adding || removingId != null

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label="Close"
        onClick={() => (busy ? undefined : onClose())}
        className="absolute inset-0 bg-ink/40"
      />
      <div className="relative z-10 flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-selvedge bg-paper shadow-xl sm:rounded-2xl">
        {/* HEADER */}
        <div className="flex items-center justify-between border-b border-selvedge px-5 py-4">
          <div>
            <h2 className="font-fraunces text-lg text-ink">Hidden articles</h2>
            <div className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              {buyer.party_name ?? 'Buyer'}
            </div>
          </div>
          <IconButton
            icon={<X size={18} />}
            ariaLabel="Close"
            variant="ghost"
            onClick={onClose}
            disabled={busy}
          />
        </div>

        {/* BODY */}
        <div className="space-y-6 overflow-y-auto px-5 py-5">
          <p className="rounded-lg border border-selvedge bg-cloth px-3 py-2 font-grotesk text-xs leading-relaxed text-ink-soft">
            Rules hide matching articles from this buyer only. They apply across
            the catalogue, search and saved items.
          </p>

          {/* CURRENT RULES */}
          <section className="space-y-3">
            <div className="font-mono text-[11px] uppercase tracking-widest text-thread">
              Current rules · {loading ? '—' : rules.length}
            </div>

            {loading ? (
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
                Loading…
              </p>
            ) : loadError ? (
              <p className="font-grotesk text-sm text-out">{loadError}</p>
            ) : rules.length === 0 ? (
              <p className="font-grotesk text-sm text-thread">
                No hidden-article rules for this buyer.
              </p>
            ) : (
              <div className="border-t border-selvedge [&>div:last-child]:border-b-0">
                {rules.map((rule) => (
                  <div
                    key={rule.id}
                    className="flex items-center justify-between gap-3 border-b border-selvedge py-3"
                  >
                    <div className="min-w-0 flex-1 font-mono text-sm text-ink">
                      {hiddenRuleLabel(rule)}
                    </div>
                    <button
                      type="button"
                      onClick={() => void remove(rule)}
                      disabled={busy}
                      aria-label="Remove rule"
                      className="relative flex-shrink-0 rounded-lg border border-selvedge bg-paper p-2 text-out transition before:absolute before:-inset-2 before:content-[''] hover:bg-out/10 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* ADD FORM */}
          <section className="space-y-4 border-t border-selvedge pt-5">
            <div className="font-mono text-[11px] uppercase tracking-widest text-thread">
              Add rule
            </div>

            {/* TYPE */}
            <div className="space-y-1.5">
              <span className="block font-grotesk text-sm text-ink-soft">
                Rule type
              </span>
              <Segmented<HiddenRuleType>
                value={type}
                onChange={setType}
                disabled={adding}
                options={[
                  { value: 'article', label: 'Article' },
                  { value: 'range', label: 'Range' },
                  { value: 'item', label: 'Item' },
                  { value: 'brand', label: 'Brand' },
                ]}
              />
            </div>

            {/* MATCHING INPUT(S) BY TYPE */}
            {type === 'article' ? (
              <DiscountInput
                label="Article number"
                value={form.article_no}
                onChange={(v) => setField('article_no', v)}
                placeholder="e.g. 103074"
              />
            ) : type === 'range' ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <DiscountInput
                  label="Range start"
                  value={form.range_start}
                  onChange={(v) => setField('range_start', v)}
                  placeholder="103000"
                />
                <DiscountInput
                  label="Range end"
                  value={form.range_end}
                  onChange={(v) => setField('range_end', v)}
                  placeholder="103999"
                />
              </div>
            ) : type === 'item' ? (
              <label className="block space-y-1.5">
                <span className="block font-grotesk text-sm text-ink-soft">
                  Item
                </span>
                <select
                  value={form.match_value}
                  onChange={(e) => setField('match_value', e.target.value)}
                  className="w-full rounded-lg border border-selvedge bg-cloth px-3 py-3 font-mono text-sm text-ink focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
                >
                  <option value="">Select an item…</option>
                  {facets.items.map((it) => (
                    <option key={it} value={it}>
                      {it}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label className="block space-y-1.5">
                <span className="block font-grotesk text-sm text-ink-soft">
                  Brand
                </span>
                <select
                  value={form.match_value}
                  onChange={(e) => setField('match_value', e.target.value)}
                  className="w-full rounded-lg border border-selvedge bg-cloth px-3 py-3 font-mono text-sm text-ink focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
                >
                  <option value="">Select a brand…</option>
                  {facets.brands.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {addError ? (
              <p className="font-grotesk text-sm text-out">{addError}</p>
            ) : null}
            {savedMsg && !addError ? (
              <p className="font-grotesk text-sm text-avail">{savedMsg}</p>
            ) : null}

            <div className="[&>button]:w-full">
              <PrimaryButton onClick={() => void add()} disabled={adding}>
                {adding ? 'Adding…' : 'Add rule'}
              </PrimaryButton>
            </div>
          </section>
        </div>

        {/* ACTIONS */}
        <div className="border-t border-selvedge px-5 py-4 [&_button]:w-full">
          <GhostButton onClick={onClose} disabled={busy}>
            Done
          </GhostButton>
        </div>
      </div>
    </div>
  )
}

// ---- ALLOWED BRANDS --------------------------------------------------------

/** Coerce the brixon_list_* jsonb payload into a plain string[] of brands. */
function toBrandList(data: unknown): string[] {
  return Array.isArray(data)
    ? data.filter((x): x is string => typeof x === 'string')
    : []
}

/** Turn the allowed-brands RPCs' coded errors into a readable line for the desk. */
function allowedBrandsErrorMessage(raw: string): string {
  if (raw.includes('not_admin')) {
    return 'You do not have permission to manage allowed brands.'
  }
  if (raw.includes('buyer_not_found')) {
    return 'That buyer was not found.'
  }
  const unknown = raw.match(/unknown_brand:\s*(.+)/)
  if (unknown) {
    return `That brand isn’t in the catalogue: ${unknown[1].trim()}`
  }
  return 'Couldn’t save allowed brands. Please try again.'
}

/**
 * Per-buyer brand allow-list. When non-empty, the buyer sees only these brands
 * (new brands stay hidden until added). Loads via brixon_list_buyer_allowed_brands,
 * saves the whole list via brixon_set_buyer_allowed_brands (both enforce is_admin).
 * Brand strings are case-sensitive and sent exactly as the catalogue returns them.
 */
function AllowedBrandsModal({
  buyer,
  onClose,
}: {
  buyer: Buyer
  onClose: () => void
}) {
  const [brands, setBrands] = useState<string[]>([])
  const [selected, setSelected] = useState<string[]>([])
  const [initial, setInitial] = useState<string[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedMsg, setSavedMsg] = useState<string | null>(null)

  // Load the buyer's current allow-list. Reset on buyer change so a stale
  // selection can't leak between buyers.
  useEffect(() => {
    let active = true
    setLoading(true)
    setLoadError(null)
    setSaveError(null)
    setSavedMsg(null)
    setSearch('')
    supabase
      .rpc('brixon_list_buyer_allowed_brands', { p_buyer_id: buyer.id })
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          console.error('brixon_list_buyer_allowed_brands failed', error)
          setLoadError('Couldn’t load allowed brands. Please try again.')
          setLoading(false)
          return
        }
        const list = toBrandList(data)
        setSelected(list)
        setInitial(list)
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [buyer.id])

  // Brand options from the catalogue facets; fetched once per open.
  useEffect(() => {
    let active = true
    supabase.rpc('brixon_list_article_facets').then(({ data }) => {
      if (!active) return
      const row = (data ?? {}) as Partial<ArticleFacets>
      setBrands(Array.isArray(row.brands) ? row.brands : [])
    })
    return () => {
      active = false
    }
  }, [])

  // Order-independent comparison against the saved baseline.
  const dirty = useMemo(() => {
    if (selected.length !== initial.length) return true
    const base = new Set(initial)
    return selected.some((b) => !base.has(b))
  }, [selected, initial])

  const selectedSet = new Set(selected)
  const q = search.trim().toLowerCase()
  const filtered = brands.filter((b) => b.toLowerCase().includes(q))

  const toggle = (brand: string) => {
    if (saving) return
    setSavedMsg(null)
    setSelected((prev) =>
      prev.includes(brand) ? prev.filter((b) => b !== brand) : [...prev, brand],
    )
  }

  // Save the whole list. An empty array clears the allow-list (buyer sees all).
  // The RPC returns the stored list, which becomes the new baseline.
  const save = async (brandsOverride?: string[]) => {
    if (saving) return
    const payload = brandsOverride ?? selected
    setSaving(true)
    setSaveError(null)
    setSavedMsg(null)
    try {
      const { data, error } = await supabase.rpc(
        'brixon_set_buyer_allowed_brands',
        { p_buyer_id: buyer.id, p_brands: payload },
      )
      if (error) throw new Error(error.message)
      const saved = toBrandList(data)
      setSelected(saved)
      setInitial(saved)
      setSavedMsg(
        payload.length === 0
          ? 'Allow-list cleared — this buyer now sees all brands.'
          : 'Allowed brands saved.',
      )
    } catch (err) {
      console.error('brixon_set_buyer_allowed_brands failed', err)
      const raw = err instanceof Error ? err.message : String(err)
      setSaveError(allowedBrandsErrorMessage(raw))
    } finally {
      setSaving(false)
    }
  }

  const clearAll = async () => {
    if (saving) return
    const ok = window.confirm(
      'Clear the allow-list? This buyer will then see all brands.',
    )
    if (!ok) return
    await save([])
  }

  const busy = saving

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label="Close"
        onClick={() => (busy ? undefined : onClose())}
        className="absolute inset-0 bg-ink/40"
      />
      <div className="relative z-10 flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-selvedge bg-paper shadow-xl sm:rounded-2xl">
        {/* HEADER */}
        <div className="flex items-center justify-between border-b border-selvedge px-5 py-4">
          <div>
            <h2 className="font-fraunces text-lg text-ink">Allowed brands</h2>
            <div className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              {buyer.party_name ?? 'Buyer'}
            </div>
          </div>
          <IconButton
            icon={<X size={18} />}
            ariaLabel="Close"
            variant="ghost"
            onClick={onClose}
            disabled={busy}
          />
        </div>

        {/* BODY */}
        <div className="space-y-6 overflow-y-auto px-5 py-5">
          <p className="rounded-lg border border-selvedge bg-cloth px-3 py-2 font-grotesk text-xs leading-relaxed text-ink-soft">
            When set, this buyer sees only these brands. New brands stay hidden
            until added here. Leave empty to show all brands.
          </p>

          {loading ? (
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              Loading…
            </p>
          ) : loadError ? (
            <p className="font-grotesk text-sm text-out">{loadError}</p>
          ) : (
            <>
              {/* SELECTED BRANDS */}
              <section className="space-y-3">
                <div className="font-mono text-[11px] uppercase tracking-widest text-thread">
                  Selected brands · {selected.length}
                </div>
                {selected.length === 0 ? (
                  <p className="font-grotesk text-sm text-thread">
                    No brands selected — this buyer sees all brands.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {selected.map((b) => (
                      <span
                        key={b}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-selvedge bg-cloth px-2.5 py-1 font-mono text-xs text-ink"
                      >
                        {b}
                        <button
                          type="button"
                          onClick={() => toggle(b)}
                          disabled={busy}
                          aria-label={`Remove ${b}`}
                          className="relative text-thread transition before:absolute before:-inset-2 before:content-[''] hover:text-out disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <X size={13} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </section>

              {/* ADD BRANDS — searchable multi-select */}
              <section className="space-y-3 border-t border-selvedge pt-5">
                <div className="font-mono text-[11px] uppercase tracking-widest text-thread">
                  Add brands
                </div>
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search brands…"
                  className="w-full rounded-lg border border-selvedge bg-cloth px-3 py-3 font-mono text-sm text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
                />
                <div className="h-56 overflow-y-auto rounded-lg border border-selvedge">
                  {filtered.length === 0 ? (
                    <p className="px-3 py-3 font-grotesk text-sm text-thread">
                      No brands match.
                    </p>
                  ) : (
                    filtered.map((b) => {
                      const on = selectedSet.has(b)
                      return (
                        <button
                          key={b}
                          type="button"
                          onClick={() => toggle(b)}
                          disabled={busy}
                          className={`flex w-full items-center justify-between gap-2 border-b border-selvedge px-3 py-2.5 text-left font-mono text-sm transition last:border-b-0 disabled:cursor-not-allowed disabled:opacity-40 ${
                            on
                              ? 'bg-indigo-wash text-ink'
                              : 'text-ink-soft hover:bg-indigo-wash'
                          }`}
                        >
                          <span className="truncate">{b}</span>
                          {on ? (
                            <Check
                              size={15}
                              className="flex-shrink-0 text-indigo"
                            />
                          ) : null}
                        </button>
                      )
                    })
                  )}
                </div>
              </section>

              {/* SAVE / CLEAR */}
              <section className="space-y-3 border-t border-selvedge pt-5">
                {dirty ? (
                  <p className="font-grotesk text-sm text-thread">
                    Unsaved changes.
                  </p>
                ) : null}
                {saveError ? (
                  <p className="font-grotesk text-sm text-out">{saveError}</p>
                ) : null}
                {savedMsg && !saveError ? (
                  <p className="font-grotesk text-sm text-avail">{savedMsg}</p>
                ) : null}
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => void clearAll()}
                    disabled={busy || (selected.length === 0 && initial.length === 0)}
                    className="font-mono text-[10px] uppercase tracking-widest text-thread transition hover:text-indigo disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Clear (show all)
                  </button>
                  <PrimaryButton
                    onClick={() => void save()}
                    disabled={saving || !dirty}
                  >
                    {saving ? 'Saving…' : 'Save'}
                  </PrimaryButton>
                </div>
              </section>
            </>
          )}
        </div>

        {/* ACTIONS */}
        <div className="border-t border-selvedge px-5 py-4 [&_button]:w-full">
          <GhostButton onClick={onClose} disabled={busy}>
            Done
          </GhostButton>
        </div>
      </div>
    </div>
  )
}

// ---- EDIT BUYER RECORD -----------------------------------------------------

/** The editable buyer-record fields, kept as strings ('' round-trips to null). */
interface BuyerForm {
  party_name: string
  contact_email: string
  fto_party_no: string
}

/**
 * A modal for editing a buyer's core record (party_name, contact_email, and
 * the FTO party link). Pre-fills from the buyer row and saves through
 * brixon_update_buyer; blank fields are left unchanged by the RPC.
 */
function BuyerEditModal({
  buyer,
  onClose,
  onSaved,
}: {
  buyer: Buyer
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const [form, setForm] = useState<BuyerForm>({
    party_name: buyer.party_name ?? '',
    contact_email: buyer.contact_email ?? '',
    fto_party_no: buyer.fto_party_no ?? '',
  })
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const set = (key: keyof BuyerForm) => (value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }))

  const save = async () => {
    if (saving) return
    setSaving(true)
    setSaveError(null)
    try {
      const { data, error } = await supabase.rpc('brixon_update_buyer', {
        p_buyer_id: buyer.id,
        p_party_name: form.party_name,
        p_contact_email: form.contact_email,
        p_fto_party_no: form.fto_party_no,
      })
      if (error) throw new Error(error.message)
      const saved = (data ?? null) as { party_name?: string | null } | null
      setSaving(false)
      onSaved(
        `Buyer updated${
          saved?.party_name ? ` — ${saved.party_name}` : ''
        }.`,
      )
    } catch (err) {
      console.error('brixon_update_buyer failed', err)
      setSaveError(
        buyerMgmtErrorMessage(err instanceof Error ? err.message : String(err)),
      )
      setSaving(false)
    }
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
            <h2 className="font-fraunces text-lg text-ink">Edit buyer</h2>
            <div className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              {buyer.party_name ?? 'Buyer'}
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
            label="Party name"
            value={form.party_name}
            onChange={set('party_name')}
            placeholder="Kapoor Textiles"
          />
          <InputField
            label="Contact email"
            type="email"
            value={form.contact_email}
            onChange={set('contact_email')}
            placeholder="buyer@house.com"
            leadingIcon={<Mail size={18} />}
          />
          <div className="space-y-1.5">
            <InputField
              label="FTO party number"
              value={form.fto_party_no}
              onChange={set('fto_party_no')}
              placeholder="P051"
            />
            <p className="font-grotesk text-xs text-thread">
              This is the FTO party link — changing it re-links this buyer to a
              different party.
            </p>
          </div>

          {saveError ? (
            <p className="font-grotesk text-sm text-out">{saveError}</p>
          ) : null}
        </div>

        {/* ACTIONS */}
        <div className="flex items-center gap-3 border-t border-selvedge px-5 py-4 [&>*]:flex-1 [&_button]:w-full">
          <GhostButton onClick={onClose} disabled={saving}>
            Cancel
          </GhostButton>
          <PrimaryButton onClick={() => void save()} disabled={saving}>
            {saving ? 'Saving…' : 'Save buyer'}
          </PrimaryButton>
        </div>
      </div>
    </div>
  )
}
