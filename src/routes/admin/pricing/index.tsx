import { useEffect, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Check, Pencil, Trash2, X } from 'lucide-react'
import AdminShell from '../../../components/AdminShell'
import PrimaryButton from '../../../components/PrimaryButton'
import GhostButton from '../../../components/GhostButton'
import RequireAdmin from '../../../lib/require-admin'
import { RequirePermission } from '../../../lib/require-permission'
import { supabase } from '../../../lib/supabase'

export const Route = createFileRoute('/admin/pricing/')({
  component: AdminPricingScreen,
})

// A wholesale price band: every numeric article number that falls inside
// [range_start, range_end] is priced at `price` when bands are applied.
interface PriceBand {
  id: string
  range_start: number
  range_end: number
  price: number
  label: string | null
}

/** "6,250" — grouped rupees; whole amounts drop the decimals. */
function rupees(value: number): string {
  return value.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  })
}

/** Turn the RPC's coded errors into a calm, readable line for the desk. */
function bandErrorMessage(raw: string): string {
  if (raw.includes('not_admin')) {
    return 'You do not have permission to edit pricing.'
  }
  if (raw.includes('invalid_range')) {
    return 'The range end must be greater than or equal to the range start.'
  }
  if (raw.includes('invalid_price')) {
    return 'Enter a price of zero or more.'
  }
  if (raw.includes('band_not_found')) {
    return 'That band was not found — it may have been deleted.'
  }
  return 'Couldn’t save the band. Please try again.'
}

function AdminPricingScreen() {
  return (
    <RequireAdmin>
      <RequirePermission has={(p) => p.manage_pricing} tab="pricing" title="Pricing">
        <AdminPricingView />
      </RequirePermission>
    </RequireAdmin>
  )
}

function AdminPricingView() {
  const [bands, setBands] = useState<PriceBand[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  // Form — editingId null means the form creates a new band.
  const [editingId, setEditingId] = useState<string | null>(null)
  const [rangeStart, setRangeStart] = useState('')
  const [rangeEnd, setRangeEnd] = useState('')
  const [price, setPrice] = useState('')
  const [label, setLabel] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  // Apply bands — a bulk write, so it is confirmed before it runs.
  const [confirmApply, setConfirmApply] = useState(false)
  const [applying, setApplying] = useState(false)
  const [applyResult, setApplyResult] = useState<string | null>(null)
  const [applyError, setApplyError] = useState<string | null>(null)

  const loadBands = async () => {
    setLoading(true)
    setLoadError(null)
    const { data, error } = await supabase
      .from('brixon_price_bands')
      .select('*')
      .order('range_start')
    if (error) {
      setLoadError("Couldn't load price bands. Please try again.")
      setLoading(false)
      return
    }
    setBands((data ?? []) as PriceBand[])
    setLoading(false)
  }

  useEffect(() => {
    void loadBands()
  }, [])

  const resetForm = () => {
    setEditingId(null)
    setRangeStart('')
    setRangeEnd('')
    setPrice('')
    setLabel('')
    setFormError(null)
  }

  const startEdit = (band: PriceBand) => {
    setEditingId(band.id)
    setRangeStart(String(band.range_start))
    setRangeEnd(String(band.range_end))
    setPrice(String(band.price))
    setLabel(band.label ?? '')
    setFormError(null)
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  const saveBand = async () => {
    if (saving) return
    setFormError(null)

    const start = Number(rangeStart.trim())
    const end = Number(rangeEnd.trim())
    const p = Number(price.trim())

    if (
      rangeStart.trim() === '' ||
      rangeEnd.trim() === '' ||
      !Number.isFinite(start) ||
      !Number.isFinite(end)
    ) {
      setFormError('Enter a numeric range start and end.')
      return
    }
    if (end < start) {
      setFormError('The range end must be greater than or equal to the range start.')
      return
    }
    if (price.trim() === '' || !Number.isFinite(p) || p < 0) {
      setFormError('Enter a price of zero or more.')
      return
    }

    setSaving(true)
    try {
      const { error } = await supabase.rpc('brixon_upsert_price_band', {
        p_id: editingId,
        p_range_start: start,
        p_range_end: end,
        p_price: p,
        p_label: label.trim(),
      })
      if (error) throw new Error(error.message)
      resetForm()
      await loadBands()
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err)
      setFormError(bandErrorMessage(raw))
    } finally {
      setSaving(false)
    }
  }

  const deleteBand = async (id: string) => {
    setDeletingId(id)
    setFormError(null)
    try {
      const { error } = await supabase.rpc('brixon_delete_price_band', {
        p_id: id,
      })
      if (error) throw new Error(error.message)
      setConfirmDeleteId(null)
      if (editingId === id) resetForm()
      await loadBands()
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err)
      setFormError(bandErrorMessage(raw))
    } finally {
      setDeletingId(null)
    }
  }

  const applyBands = async () => {
    if (applying) return
    setApplying(true)
    setApplyError(null)
    setApplyResult(null)
    try {
      const { data, error } = await supabase.rpc('brixon_apply_price_bands')
      if (error) throw new Error(error.message)
      const updated =
        (data as { articles_updated?: number } | null)?.articles_updated ?? 0
      setApplyResult(
        `${updated} ${updated === 1 ? 'article' : 'articles'} updated.`,
      )
      setConfirmApply(false)
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err)
      setApplyError(
        raw.includes('not_admin')
          ? 'You do not have permission to apply bands.'
          : "Couldn't apply bands. Please try again.",
      )
    } finally {
      setApplying(false)
    }
  }

  return (
    <AdminShell eyebrow="Brixon Admin" title="Pricing" activeTab="pricing">
      <div className="space-y-6">
        {/* EXPLAINER */}
        <section className="space-y-2 rounded-xl border border-selvedge bg-cloth p-5">
          <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
            Price bands
          </h2>
          <p className="font-grotesk text-sm text-ink-soft">
            Bands set the wholesale price for articles by article-number range.
            Applying bands fills the price for every numeric article inside a
            band&rsquo;s range. Articles you price by hand are marked{' '}
            <span className="font-mono text-xs uppercase tracking-widest text-orange">
              manual
            </span>{' '}
            and are protected — bands never overwrite them.
          </p>
        </section>

        {/* APPLY BANDS */}
        <section className="space-y-3 rounded-xl border border-selvedge bg-cloth p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
                Apply bands
              </h2>
              <p className="mt-1 font-grotesk text-sm text-ink-soft">
                Sets prices across the catalogue from the bands below.
              </p>
            </div>
            {!confirmApply ? (
              <PrimaryButton
                onClick={() => {
                  setApplyResult(null)
                  setApplyError(null)
                  setConfirmApply(true)
                }}
                disabled={applying || bands.length === 0}
              >
                Apply bands
              </PrimaryButton>
            ) : null}
          </div>

          {confirmApply ? (
            <div className="space-y-3 rounded-lg border border-orange/40 bg-paper p-4">
              <p className="font-grotesk text-sm text-ink">
                This will set prices for all articles in your bands&rsquo;
                ranges, except manually-priced ones. Continue?
              </p>
              <div className="flex flex-wrap gap-3">
                <PrimaryButton
                  onClick={() => void applyBands()}
                  disabled={applying}
                >
                  {applying ? 'Applying…' : 'Continue'}
                </PrimaryButton>
                <GhostButton
                  onClick={() => setConfirmApply(false)}
                  disabled={applying}
                >
                  Cancel
                </GhostButton>
              </div>
            </div>
          ) : null}

          {applyResult ? (
            <p className="font-grotesk text-sm text-avail">{applyResult}</p>
          ) : null}
          {applyError ? (
            <p className="font-grotesk text-sm text-out">{applyError}</p>
          ) : null}
        </section>

        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          {/* BANDS LIST */}
          <div className="space-y-3">
            <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
              Bands · {loading ? '—' : bands.length}
            </h2>

            {loading ? (
              <div className="py-16 text-center">
                <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
                  Loading…
                </p>
              </div>
            ) : loadError ? (
              <div className="py-16 text-center">
                <p className="font-grotesk text-sm text-out">{loadError}</p>
              </div>
            ) : bands.length === 0 ? (
              <div className="py-16 text-center">
                <p className="font-grotesk text-sm text-thread">
                  No bands yet. Add the first one to price articles by range.
                </p>
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-selvedge bg-cloth">
                <div className="hidden grid-cols-[1.4fr_1fr_1.1fr] gap-3 border-b border-selvedge px-4 py-2 font-mono text-[11px] uppercase tracking-widest text-thread sm:grid">
                  <span>Range</span>
                  <span className="text-right">Price</span>
                  <span className="text-right">Actions</span>
                </div>

                {bands.map((band) => {
                  const confirming = confirmDeleteId === band.id
                  const deleting = deletingId === band.id
                  const active = editingId === band.id
                  return (
                    <div
                      key={band.id}
                      className={`border-b border-selvedge px-4 py-3 last:border-b-0 ${
                        active ? 'bg-indigo-wash' : ''
                      }`}
                    >
                      <div className="flex flex-col gap-2 sm:grid sm:grid-cols-[1.4fr_1fr_1.1fr] sm:items-center sm:gap-3">
                        <div className="min-w-0">
                          <div className="font-mono text-sm font-bold text-ink">
                            {band.range_start}–{band.range_end}
                          </div>
                          {band.label ? (
                            <div className="truncate font-grotesk text-xs text-thread">
                              {band.label}
                            </div>
                          ) : null}
                        </div>
                        <div className="whitespace-nowrap font-mono text-sm text-ink sm:text-right">
                          Rs. {rupees(band.price)}
                        </div>
                        <div className="flex gap-1.5 sm:justify-end">
                          <RowIconButton
                            label={`Edit band ${band.range_start}–${band.range_end}`}
                            onClick={() => startEdit(band)}
                          >
                            <Pencil size={15} />
                          </RowIconButton>
                          <RowIconButton
                            label={`Delete band ${band.range_start}–${band.range_end}`}
                            onClick={() => setConfirmDeleteId(band.id)}
                          >
                            <Trash2 size={15} />
                          </RowIconButton>
                        </div>
                      </div>

                      {confirming ? (
                        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-out/30 bg-paper px-3 py-2.5">
                          <span className="font-grotesk text-sm text-ink">
                            Delete this band?
                          </span>
                          <div className="ml-auto flex gap-2">
                            <button
                              type="button"
                              onClick={() => void deleteBand(band.id)}
                              disabled={deleting}
                              className="rounded-lg border border-out bg-transparent px-3 py-1.5 font-mono text-xs uppercase tracking-widest text-out transition hover:bg-out/10 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              {deleting ? 'Deleting…' : 'Delete'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              disabled={deleting}
                              className="rounded-lg border border-selvedge bg-paper px-3 py-1.5 font-mono text-xs uppercase tracking-widest text-ink-soft transition hover:bg-indigo-wash disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* ADD / EDIT FORM */}
          <div className="space-y-4 rounded-xl border border-selvedge bg-cloth p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
                {editingId ? 'Edit band' : 'Add band'}
              </h2>
              {editingId ? (
                <button
                  type="button"
                  onClick={resetForm}
                  className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-widest text-thread transition hover:text-ink-soft"
                >
                  <X size={13} /> New
                </button>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <NumberField
                label="Range start"
                value={rangeStart}
                onChange={setRangeStart}
                placeholder="1000"
              />
              <NumberField
                label="Range end"
                value={rangeEnd}
                onChange={setRangeEnd}
                placeholder="1999"
              />
            </div>
            <NumberField
              label="Price (Rs. / mtr)"
              value={price}
              onChange={setPrice}
              placeholder="250"
            />
            <label className="block space-y-1.5">
              <span className="block font-grotesk text-sm text-ink-soft">
                Label <span className="text-thread">· optional</span>
              </span>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Cotton shirtings"
                className="w-full rounded-lg border border-selvedge bg-paper px-3 py-3 font-grotesk text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
              />
            </label>

            {formError ? (
              <p className="font-grotesk text-sm text-out">{formError}</p>
            ) : null}

            <div className="[&>button]:w-full">
              <PrimaryButton
                onClick={() => void saveBand()}
                disabled={saving}
                icon={<Check size={18} />}
              >
                {saving
                  ? 'Saving…'
                  : editingId
                    ? 'Save changes'
                    : 'Add band'}
              </PrimaryButton>
            </div>
          </div>
        </div>
      </div>
    </AdminShell>
  )
}

function RowIconButton({
  children,
  label,
  onClick,
}: {
  children: React.ReactNode
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="relative flex h-8 w-8 items-center justify-center rounded-lg border border-selvedge bg-paper text-ink-soft transition before:absolute before:-inset-1.5 before:content-[''] hover:bg-indigo-wash hover:text-ink"
    >
      {children}
    </button>
  )
}

function NumberField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
}) {
  return (
    <label className="block space-y-1.5">
      <span className="block font-grotesk text-sm text-ink-soft">{label}</span>
      <input
        type="text"
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-lg border border-selvedge bg-paper px-3 py-3 font-mono text-ink placeholder:text-thread focus:border-indigo focus:outline-none focus:ring-2 focus:ring-indigo/30"
      />
    </label>
  )
}
